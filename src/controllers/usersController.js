import bcrypt from "bcryptjs";
import User from "../models/User.js";
import QueueItem from "../models/QueueItem.js";
import { createUserSchema, updateUserSchema, resetPasswordSchema, zodToDetails, can, ROLES } from "@tradeperfect/shared";
import { nextId } from "../utils/counters.js";
import { toUserDTO } from "../utils/toDto.js";
import { auditService } from "../services/auditService.js";
import { notFound, businessRule, validationFailed } from "../utils/AppError.js";

async function activeAdminCount(excludeUserId) {
  return User.countDocuments({ role: "SYS_ADMIN", active: true, userId: { $ne: excludeUserId } });
}

export const usersController = {
  // GET /users?role=OPS_USER&includeInactive=true
  // Ops Manager: active users (assignee list). Sys Admin: can include inactive users.
  async list(req, res, next) {
    try {
      const filter = {};
      const wantInactive = req.query.includeInactive === "true" && can(req.user, "MANAGE_USERS");
      if (!wantInactive) filter.active = true;
      if (req.query.role) {
        const roles = String(req.query.role).split(",").filter((r) => ROLES.includes(r));
        filter.role = { $in: roles };
      }
      const users = await User.find(filter).sort({ active: -1, name: 1 }).lean();
      res.status(200).json({ items: users.map(toUserDTO) });
    } catch (err) {
      next(err);
    }
  },

  // POST /users - Sys Admin creates an account (no public signup)
  async create(req, res, next) {
    try {
      const parsed = createUserSchema.safeParse(req.body || {});
      if (!parsed.success) return next(validationFailed(zodToDetails(parsed.error)));
      const { username, name, email, role, password } = parsed.data;

      if (await User.exists({ username })) {
        return next(validationFailed([{ field: "username", ruleId: "USER", message: `Username ${username} is already taken.` }]));
      }
      if (await User.exists({ email })) {
        return next(validationFailed([{ field: "email", ruleId: "USER", message: "An account with this email already exists." }]));
      }

      const user = await User.create({
        userId: await nextId("user", "U", 4),
        username, name, email, role,
        passwordHash: await bcrypt.hash(password, 10),
        passwordChangedAt: new Date(),
        active: true,
        createdBy: req.user.userId
      });
      await auditService.log({ eventType: "USER_CREATED", actor: req.user,
        details: { userId: user.userId, username, role } });
      res.status(201).json({ user: toUserDTO(user) });
    } catch (err) {
      if (err?.code === 11000) {
        return next(validationFailed([{ field: "username", ruleId: "USER", message: "Username is already taken." }]));
      }
      next(err);
    }
  },

  // PATCH /users/:userId { name?, email?, role?, active? }
  async update(req, res, next) {
    try {
      const parsed = updateUserSchema.safeParse(req.body || {});
      if (!parsed.success) return next(validationFailed(zodToDetails(parsed.error)));
      const changes = parsed.data;

      const user = await User.findOne({ userId: req.params.userId });
      if (!user) return next(notFound("User not found."));

      const self = user.userId === req.user.userId;
      const losingAdmin = user.role === "SYS_ADMIN" && user.active &&
        ((changes.role && changes.role !== "SYS_ADMIN") || changes.active === false);
      if (self && (changes.active === false || (changes.role && changes.role !== user.role))) {
        return next(businessRule("You cannot deactivate yourself or change your own role."));
      }
      if (losingAdmin && (await activeAdminCount(user.userId)) === 0) {
        return next(businessRule("At least one active System Administrator must remain."));
      }

      // An Ops User with open repair work cannot be deactivated or moved out of OPS_USER
      const leavingOps = user.role === "OPS_USER" &&
        (changes.active === false || (changes.role && changes.role !== "OPS_USER"));
      if (leavingOps) {
        const open = await QueueItem.countDocuments({ assigneeId: user.userId, status: { $in: ["OPEN", "IN_PROGRESS"] } });
        if (open > 0) {
          return next(businessRule(`${user.name} still has ${open} open repair item(s). Reassign them first.`));
        }
      }

      const before = { name: user.name, email: user.email, role: user.role, active: user.active };
      const changed = Object.keys(changes).filter((k) => before[k] !== changes[k]);
      if (changed.length === 0) return next(businessRule("Nothing changed."));

      Object.assign(user, changes);
      user.updatedBy = req.user.userId;
      if (changed.includes("role") || changed.includes("active")) {
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;   // force sign-in with new access
      }
      await user.save();
      await auditService.log({ eventType: "USER_UPDATED", actor: req.user,
        details: { userId: user.userId, changes: changed.map((k) => ({ field: k, from: before[k], to: changes[k] })) } });
      res.status(200).json({ user: toUserDTO(user) });
    } catch (err) {
      next(err);
    }
  },

  // POST /users/:userId/reset-password { newPassword }
  async resetPassword(req, res, next) {
    try {
      const parsed = resetPasswordSchema.safeParse(req.body || {});
      if (!parsed.success) return next(validationFailed(zodToDetails(parsed.error)));
      const user = await User.findOne({ userId: req.params.userId });
      if (!user) return next(notFound("User not found."));

      user.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
      user.passwordChangedAt = new Date();
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      user.updatedBy = req.user.userId;
      await user.save();
      await auditService.log({ eventType: "PASSWORD_RESET", actor: req.user, details: { userId: user.userId } });
      res.status(200).json({ user: toUserDTO(user) });
    } catch (err) {
      next(err);
    }
  }
};
