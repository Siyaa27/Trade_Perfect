import mongoose from "mongoose";
import { QUEUE_STATUS, PRIORITY } from "@tradeperfect/shared";

const ACTIVE = ["OPEN", "IN_PROGRESS"];

const queueItemSchema = new mongoose.Schema({
  queueId: { type: String, required: true, unique: true },
  tradeId: { type: String, required: true, unique: true },
  symbol: { type: String, required: true },
  counterparty: { type: String, required: true },
  settlementDate: { type: String, required: true },
  finalScore: { type: Number, required: true },
  riskStatus: { type: String, required: true },
  priority: { type: String, enum: PRIORITY, required: true },
  priorityRank: { type: Number, required: true },
  status: { type: String, enum: QUEUE_STATUS, default: "OPEN" },
  // true while OPEN / IN_PROGRESS - lets the list show live work above closed items
  isActive: { type: Boolean, default: true },
  likelyReason: { type: String },
  suggestedAction: { type: String },
  assigneeId: { type: String, default: null },
  assigneeName: { type: String, default: null },
  assignedBy: { type: String, default: null },
  assignedAt: { type: String, default: null },
  appliedFix: { type: String, default: null },
  appliedBy: { type: String, default: null },
  appliedAt: { type: String, default: null },
  // Every re-score that changed the score or priority (Q/FR-RQ-014, FR-AT-003)
  priorityHistory: [{
    _id: false,
    at: String,
    from: String,
    to: String,
    scoreFrom: Number,
    scoreTo: Number,
    reason: String,
    by: String
  }],
  resolution: {
    type: { type: String },
    note: { type: String },
    by: { type: String },
    byName: { type: String },
    at: { type: String },
    feedbackLabel: { type: String }
  }
}, { timestamps: true, versionKey: false });

queueItemSchema.pre("save", function setActive(next) {
  this.isActive = ACTIVE.includes(this.status);
  next();
});

// Default queue order: live work first, then HIGH > MEDIUM > LOW, then highest score, then soonest settlement
queueItemSchema.index({ isActive: -1, priorityRank: -1, finalScore: -1, settlementDate: 1 });
queueItemSchema.index({ assigneeId: 1, isActive: -1, priorityRank: -1 });
queueItemSchema.index({ status: 1, priority: 1 });

export default mongoose.model("QueueItem", queueItemSchema);
