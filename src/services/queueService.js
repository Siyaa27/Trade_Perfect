import QueueItem from "../models/QueueItem.js";
import { nextId } from "../utils/counters.js";
import { auditService } from "./auditService.js";

const SYSTEM = { userId: "system", name: "System", role: "SYSTEM" };
const ACTIVE = ["OPEN", "IN_PROGRESS"];

// Repair queue entry rule (Q/FR-RQ-001/002, team decision):
//   every scored trade with finalScore > 0 gets a queue item:
//   EXCEPTION -> HIGH, MONITOR -> MEDIUM, PASS (0 < score < 0.5) -> LOW.
//   REJECTED (hard gate) and PENDING_SCORE never enter the queue.
export const queueService = {
  async upsertFromScore(trade, { actor, fix } = {}) {
    if (["REJECTED", "PENDING_SCORE"].includes(trade.riskStatus)) return;

    const score = trade.riskScore;
    const pr = trade.priority;
    const minScore = Number(process.env.QUEUE_MIN_SCORE) || 0;
    const who = actor || SYSTEM;
    const now = new Date().toISOString();

    let item = await QueueItem.findOne({ tradeId: trade.tradeId });

    if (!item) {
      if (!(score > minScore)) return;   // score 0.0 -> nothing to repair
      const queueId = await nextId("queue", "Q", 6);
      item = new QueueItem({
        queueId,
        tradeId: trade.tradeId,
        symbol: trade.symbol,
        counterparty: trade.counterparty,
        settlementDate: trade.settlementDate,
        finalScore: score,
        riskStatus: trade.riskStatus,
        priority: pr,
        priorityRank: trade.priorityRank,
        status: "OPEN",
        likelyReason: trade.score?.likelyReason,
        suggestedAction: trade.score?.suggestedAction,
        priorityHistory: [{ at: now, from: null, to: pr, scoreFrom: null, scoreTo: score, reason: "CREATED", by: who.name }]
      });
      await item.save();
      await auditService.log({
        eventType: "QUEUE_CREATED", actor: who, tradeId: trade.tradeId, queueId,
        tradeDate: trade.tradeDate, settlementDate: trade.settlementDate,
        details: { priority: pr, finalScore: score }
      });
    } else {
      const prevPriority = item.priority;
      const prevScore = item.finalScore;
      const prevStatus = item.status;

      item.finalScore = score;
      item.riskStatus = trade.riskStatus;
      item.priority = pr;
      item.priorityRank = trade.priorityRank;
      item.likelyReason = trade.score?.likelyReason;
      item.suggestedAction = trade.score?.suggestedAction;
      item.settlementDate = trade.settlementDate;
      if (prevPriority !== pr || prevScore !== score) {
        item.priorityHistory.push({ at: now, from: prevPriority, to: pr, scoreFrom: prevScore, scoreTo: score,
          reason: fix ? "FIX_APPLIED" : "RESCORED", by: who.name });
      }

      if (fix) {
        item.appliedFix = fix.appliedFix;
        item.appliedBy = who.name;
        item.appliedAt = now;
        // Fixed: resolved once the re-score is LOW (PASS); otherwise stays with the assignee
        if (pr === "LOW" || !(score > minScore)) {
          item.status = "RESOLVED";
          item.resolution = { type: "FIXED", note: fix.fixNote || "", by: who.userId, byName: who.name, at: now };
        }
      } else if (prevStatus === "RESOLVED" && (pr === "HIGH" || pr === "MEDIUM")) {
        // Trade amended later and is risky again -> back to work
        item.status = item.assigneeId ? "IN_PROGRESS" : "OPEN";
        item.resolution = undefined;
        await auditService.log({
          eventType: "QUEUE_REOPENED", actor: who, tradeId: trade.tradeId, queueId: item.queueId,
          details: { priority: pr, finalScore: score, status: item.status }
        });
      }
      await item.save();
    }

    trade.queueId = item.queueId;
    trade.queueStatus = item.status;
    await trade.save();
  },

  // One-time backfill for items created before isActive existed
  async backfill() {
    await QueueItem.updateMany({ isActive: { $exists: false }, status: { $in: ACTIVE } }, { $set: { isActive: true } });
    await QueueItem.updateMany({ isActive: { $exists: false }, status: { $nin: ACTIVE } }, { $set: { isActive: false } });
  }
};
