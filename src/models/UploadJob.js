import mongoose from "mongoose";

// One bulk CSV upload (FR-TB-007/009). Progress is read by the UI while it runs.
const uploadJobSchema = new mongoose.Schema({
  jobId: { type: String, required: true, unique: true },
  fileName: { type: String, required: true },
  uploadedBy: { userId: String, name: String, role: String },
  asOfMode: { type: String, default: "TODAY" },
  status: { type: String, enum: ["RUNNING", "COMPLETED", "FAILED"], default: "RUNNING" },
  total: { type: Number, default: 0 },
  processed: { type: Number, default: 0 },
  accepted: { type: Number, default: 0 },
  rejected: { type: Number, default: 0 },
  byStatus: { type: mongoose.Schema.Types.Mixed, default: {} },
  // [{ row, tradeId, reasons: [{ field, ruleId, message }] }] - downloadable as CSV
  rejections: { type: Array, default: [] },
  startedAt: { type: Date, default: Date.now },
  finishedAt: { type: Date, default: null },
  durationMs: { type: Number, default: null },
  error: { type: String, default: null }
}, { timestamps: true, versionKey: false });

uploadJobSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model("UploadJob", uploadJobSchema);
