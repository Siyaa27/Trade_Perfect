import multer from "multer";
import UploadJob from "../models/UploadJob.js";
import { bulkService } from "../services/bulkService.js";
import { UPLOAD_LIMITS, can } from "@tradeperfect/shared";
import { fileInvalid, forbidden, notFound, businessRule } from "../utils/AppError.js";
import { sendCsv } from "../utils/csv.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMITS.maxBytes, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.csv$/i.test(file.originalname))
}).single("file");

// multer errors -> clear 400 messages
export function receiveCsv(req, res, next) {
  upload(req, res, (err) => {
    if (err?.code === "LIMIT_FILE_SIZE") return next(fileInvalid(`The file is larger than ${UPLOAD_LIMITS.maxBytes / 1024 / 1024} MB.`));
    if (err) return next(fileInvalid(err.message));
    if (!req.file) return next(fileInvalid("Attach one .csv file."));
    next();
  });
}

const canSee = (job, user) => job.uploadedBy?.userId === user.userId || ["OPS_MANAGER", "SYS_ADMIN"].includes(user.role);

const toJobDTO = (j) => {
  const elapsedMs = (j.finishedAt ? new Date(j.finishedAt) : new Date()) - new Date(j.startedAt);
  const rate = j.processed > 0 ? elapsedMs / j.processed : null;   // ms per row so far
  return {
    jobId: j.jobId, fileName: j.fileName, status: j.status, asOfMode: j.asOfMode, uploadedBy: j.uploadedBy?.name,
    total: j.total, processed: j.processed, accepted: j.accepted, rejected: j.rejected, byStatus: j.byStatus || {},
    startedAt: j.startedAt, finishedAt: j.finishedAt, elapsedMs, durationMs: j.durationMs, error: j.error,
    // Estimate from the measured speed of this job so far
    etaMs: j.status === "RUNNING" && rate ? Math.round(rate * (j.total - j.processed)) : null
  };
};

export const bulkController = {
  // POST /trades/bulk (multipart: file, asOfMode) -> 202 + job; processing continues in the background
  async upload(req, res, next) {
    try {
      const asOfMode = req.body.asOfMode === "TRADE_DATE" ? "TRADE_DATE" : "TODAY";
      if (asOfMode === "TRADE_DATE" && !can(req.user, "REPLAY_MODE")) {
        return next(forbidden("Historical replay mode is for Ops Managers and System Administrators."));
      }
      if (await UploadJob.exists({ status: "RUNNING" })) {
        return next(businessRule("Another upload is being processed. Wait for it to finish, then upload again."));
      }
      const rows = bulkService.parse(req.file.buffer);
      const job = await bulkService.start({ rows, fileName: req.file.originalname, user: req.user, asOfMode });
      res.status(202).json(toJobDTO(job.toObject()));
    } catch (err) {
      next(err);
    }
  },

  // GET /trades/bulk/:jobId - progress
  async getJob(req, res, next) {
    try {
      const job = await UploadJob.findOne({ jobId: req.params.jobId }, { rejections: 0 }).lean();
      if (!job) return next(notFound("Upload job not found."));
      if (!canSee(job, req.user)) return next(forbidden());
      res.status(200).json(toJobDTO(job));
    } catch (err) {
      next(err);
    }
  },

  // GET /trades/bulk/:jobId/rejections.csv - rejected rows with reasons (FR-TB-009)
  async rejectionsCsv(req, res, next) {
    try {
      const job = await UploadJob.findOne({ jobId: req.params.jobId }).lean();
      if (!job) return next(notFound("Upload job not found."));
      if (!canSee(job, req.user)) return next(forbidden());
      const rows = (job.rejections || []).map((r) => [r.row, r.tradeId,
        r.reasons.map((x) => x.ruleId).join("; "), r.reasons.map((x) => `${x.field}: ${x.message}`).join(" | ")]);
      sendCsv(res, `rejected_rows_${job.jobId}.csv`, ["CSV row", "Trade ID", "Rule IDs", "Reasons"], rows);
    } catch (err) {
      next(err);
    }
  }
};
