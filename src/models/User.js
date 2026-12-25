import mongoose from "mongoose";
import { ROLES } from "@tradeperfect/shared";

const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, enum: ROLES, required: true },
  passwordHash: { type: String, required: true },
  active: { type: Boolean, default: true },
  // Bumped on role change, deactivation and password change/reset:
  // every older JWT stops working at once.
  tokenVersion: { type: Number, default: 0 },
  passwordChangedAt: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  createdBy: { type: String, default: null },
  updatedBy: { type: String, default: null }
}, {
  timestamps: true,
  versionKey: false
});

userSchema.index({ role: 1, active: 1 });

export default mongoose.model("User", userSchema);
