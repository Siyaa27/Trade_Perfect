import { readTradeCsv } from "../utils/tradeCsv.js";
import Trade from "../models/Trade.js";
import TradeVersion from "../models/TradeVersion.js";
import QueueItem from "../models/QueueItem.js";
import AuditEvent from "../models/AuditEvent.js";
import Counter from "../models/Counter.js";
import UploadJob from "../models/UploadJob.js";
import { CSV_HEADER, UPLOAD_LIMITS, PRIORITY_RANK, MSG } from "@tradeperfect/shared";
import { validationService } from "./validationService.js";
import { riskClient } from "./riskClient.js";
import { auditService } from "./auditService.js";
import { fileInvalid } from "../utils/AppError.js";

const CHUNK = 1000;   // one risk-service call and one set of DB writes per 1000 rows
const MAX_REJECTIONS = 20000;   // rejected rows kept with reasons for the CSV report

// Reserve n consecutive IDs in one atomic call: returns [first..last]
async function reserveIds(name, prefix, n) {
  if (n === 0) return [];
  const c = await Counter.findByIdAndUpdate(name, { $inc: { seq: n } }, { new: true, upsert: true });
  return Array.from({ length: n }, (_, i) => `${prefix}${String(c.seq - n + 1 + i).padStart(6, "0")}`);
}

export const bulkService = {
  // Header, size and row-count checks happen before a job is created (fail fast, FR-TB-007)
  parse(buffer) {
    let records;
    try {
      records = readTradeCsv(buffer);   // accepts the template header AND the provided dataset header
    } catch (e) {
      throw fileInvalid(`The file is not a valid CSV: ${e.message}`);
    }
    const header = records.length ? Object.keys(records[0]) : [];
    const missing = CSV_HEADER.filter((h) => !header.includes(h));
    if (missing.length) {
      throw fileInvalid(`Missing columns: ${missing.join(", ")}. Found: ${header.join(", ")}. Download the template for the expected header.`);
    }
    if (records.length === 0) throw fileInvalid("The file has no data rows.");
    if (records.length > UPLOAD_LIMITS.maxRows) {
      throw fileInvalid(`The file has ${records.length.toLocaleString()} rows. The limit is ${UPLOAD_LIMITS.maxRows.toLocaleString()} per upload.`);
    }
    return records;
  },

  async start({ rows, fileName, user, asOfMode }) {
    const [jobId] = await reserveIds("job", "J", 1);
    const job = await UploadJob.create({ jobId, fileName, uploadedBy: user, asOfMode, total: rows.length });
    await auditService.log({ eventType: "BULK_UPLOAD_STARTED", actor: user, details: { jobId, fileName, rows: rows.length, asOfMode } });
    // Runs in the background; the UI polls GET /trades/bulk/:jobId for progress
    setImmediate(() => this.process(job.jobId, rows, user, asOfMode).catch(async (err) => {
      console.error("Bulk job failed:", err);
      await UploadJob.updateOne({ jobId }, { status: "FAILED", error: err.message, finishedAt: new Date() });
    }));
    return job;
  },

  async process(jobId, rows, user, asOfMode) {
    const t0 = Date.now();
    const seenInFile = new Set();
    const byStatus = { PASS: 0, MONITOR: 0, EXCEPTION: 0, REJECTED: 0, PENDING_SCORE: 0 };
    let accepted = 0;
    let rejected = 0;
    const minScore = Number(process.env.QUEUE_MIN_SCORE) || 0;
    const actor = user;

    for (let start = 0; start < rows.length; start += CHUNK) {
      const chunk = rows.slice(start, start + CHUNK);

      // 1. Validate: schema + master data (R-002..R-007) + duplicate in file (R-001)
      const checked = chunk.map((raw, i) => {
        const rowNo = start + i + 2;   // +2 = header line + 1-based
        const { data, errors } = validationService.validateBulkRow(raw);
        const tradeId = String(raw.tradeId ?? "").trim().toUpperCase();
        if (tradeId && seenInFile.has(tradeId)) errors.push({ field: "tradeId", ruleId: "R-001", message: MSG.R001_DUP(tradeId) });
        if (tradeId) seenInFile.add(tradeId);
        return { rowNo, raw, tradeId, data, errors };
      });

      // 2. Duplicate against trades already in the database (R-001)
      const ids = checked.filter((c) => c.tradeId).map((c) => c.tradeId);
      const existing = new Set((await Trade.find({ tradeId: { $in: ids } }, { tradeId: 1 }).lean()).map((t) => t.tradeId));
      for (const c of checked) {
        if (existing.has(c.tradeId) && !c.errors.some((e) => e.ruleId === "R-001")) {
          c.errors.push({ field: "tradeId", ruleId: "R-001", message: MSG.R001_DUP(c.tradeId) });
        }
      }

      const valid = checked.filter((c) => c.errors.length === 0);
      const invalid = checked.filter((c) => c.errors.length > 0);

      // 3. Score all valid rows in ONE call. Risk service down -> PENDING_SCORE (re-scored by the 30 s job)
      const docs = valid.map((c) => new Trade({
        ...c.data, tradeId: c.tradeId, traderUserId: user.userId, source: "BULK", asOfMode, uploadJobId: jobId, version: 1
      }));
      const scoreRes = docs.length ? await riskClient.scoreTrades(docs, asOfMode, { bulk: true, requestId: jobId }) : { byId: new Map() };
      docs.forEach((d) => { riskClient.applyScore(d, scoreRes.byId.get(d.tradeId)); d.scoreAttempts = 1; });

      // 4. Queue items for every scored trade with score > 0 (same rule as single booking)
      const toQueue = docs.filter((d) => !["PENDING_SCORE", "REJECTED"].includes(d.riskStatus) && d.riskScore > minScore);
      const queueIds = await reserveIds("queue", "Q", toQueue.length);
      const now = new Date().toISOString();
      const queueDocs = toQueue.map((d, i) => {
        d.queueId = queueIds[i];
        d.queueStatus = "OPEN";
        return {
          queueId: queueIds[i], tradeId: d.tradeId, symbol: d.symbol, counterparty: d.counterparty, settlementDate: d.settlementDate,
          finalScore: d.riskScore, riskStatus: d.riskStatus, priority: d.priority, priorityRank: PRIORITY_RANK[d.priority] ?? 0,
          status: "OPEN", isActive: true, likelyReason: d.score?.likelyReason, suggestedAction: d.score?.suggestedAction,
          priorityHistory: [{ at: now, from: null, to: d.priority, scoreFrom: null, scoreTo: d.riskScore, reason: "CREATED", by: actor.name }]
        };
      });

      // 5. Rejected rows with a usable, new tradeId are stored as REJECTED trades:
      //    shown on the dashboard, no queue ID, not editable (FR-RQ-011/012).
      //    Empty or duplicate IDs cannot be stored twice - they are only in the rejected-rows report.
      const rejectedDocs = invalid
        .filter((c) => c.tradeId && !existing.has(c.tradeId) && !c.errors.some((e) => e.ruleId === "R-001"))
        .map((c) => ({
          tradeId: c.tradeId, version: 1, tradeType: c.raw.tradeType, symbol: c.raw.symbol, quantity: c.raw.quantity,
          price: c.raw.price, counterparty: c.raw.counterparty, tradeDate: c.raw.tradeDate, settlementDate: c.raw.settlementDate,
          accountId: c.raw.accountId, traderName: c.raw.traderName, traderUserId: user.userId,
          ssiMatched: c.raw.ssiMatched, currencyMatched: c.raw.currencyMatched, source: "BULK", asOfMode, uploadJobId: jobId,
          riskStatus: "REJECTED", priority: null, priorityRank: 0, riskScore: 1, score: null,
          rejectionReasons: c.errors, queueId: null, queueStatus: null, scoreAttempts: 0,
          createdAt: new Date(), updatedAt: new Date()
        }));

      // 6. Write everything for this chunk in a few bulk calls
      if (docs.length) await Trade.insertMany(docs, { ordered: false });
      if (rejectedDocs.length) await Trade.collection.insertMany(rejectedDocs, { ordered: false });   // raw values, as sent upstream
      if (queueDocs.length) await QueueItem.insertMany(queueDocs, { ordered: false });
      if (docs.length) {
        await TradeVersion.insertMany(docs.map((d) => ({
          tradeId: d.tradeId, version: 1, snapshot: d.toObject(), riskStatus: d.riskStatus, finalScore: d.riskScore,
          score: d.score, changedBy: { userId: user.userId, name: user.name }, reason: "BULK_UPLOAD"
        })), { ordered: false });
      }
      const events = [];
      for (const d of docs) {
        const base = { actor, tradeId: d.tradeId, tradeDate: d.tradeDate, settlementDate: d.settlementDate };
        const chain = [{ ...base, eventType: "TRADE_SUBMITTED", details: { source: "BULK", jobId } }];
        if (d.score) chain.push({ ...base, eventType: "TRADE_SCORED", details: {
          finalScore: d.score.finalScore, ruleScore: d.score.ruleScore, mlScore: d.score.mlScore, riskStatus: d.riskStatus,
          priority: d.priority, scoringMode: d.score.scoringMode, modelVersion: scoreRes.modelVersion, ruleConfigVersion: d.score.ruleConfigVersion } });
        if (d.queueId) chain.push({ ...base, queueId: d.queueId, eventType: "QUEUE_CREATED", details: { priority: d.priority, finalScore: d.riskScore } });
        events.push(...auditService.buildChain(d.tradeId, chain));
      }
      for (const r of rejectedDocs) {
        events.push(...auditService.buildChain(r.tradeId, [{ actor, tradeId: r.tradeId, eventType: "TRADE_REJECTED",
          details: { source: "BULK", jobId, reasons: r.rejectionReasons } }]));
      }
      if (events.length) await AuditEvent.insertMany(events, { ordered: false });

      // 7. Progress for the UI
      docs.forEach((d) => { byStatus[d.riskStatus] = (byStatus[d.riskStatus] || 0) + 1; });
      byStatus.REJECTED += invalid.length;
      accepted += docs.length;
      rejected += invalid.length;
      await UploadJob.updateOne({ jobId }, {
        $set: { processed: start + chunk.length, accepted, rejected, byStatus },
        // Keep at most MAX_REJECTIONS rows with reasons (the counts stay exact)
        $push: { rejections: { $each: invalid.slice(0, Math.max(0, MAX_REJECTIONS - (rejected - invalid.length)))
          .map((c) => ({ row: c.rowNo, tradeId: c.tradeId || "(empty)", reasons: c.errors })) } }
      });
    }

    const durationMs = Date.now() - t0;
    await UploadJob.updateOne({ jobId }, { status: "COMPLETED", finishedAt: new Date(), durationMs });
    await auditService.log({ eventType: "BULK_UPLOAD_COMPLETED", actor,
      details: { jobId, total: rows.length, accepted, rejected, byStatus, durationMs } });
  },

  // A job interrupted by a server restart can never finish - mark it so the UI does not wait forever
  async failInterrupted() {
    await UploadJob.updateMany({ status: "RUNNING" }, { status: "FAILED", error: "Server restarted during processing. Rows already saved will show as duplicates (R-001) if you upload the same file again.", finishedAt: new Date() });
  }
};
