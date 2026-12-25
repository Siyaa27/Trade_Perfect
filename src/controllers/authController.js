import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { changePasswordSchema, signupSchema, zodToDetails } from "@tradeperfect/shared";
import { nextId } from "../utils/counters.js";
import { unauthorized, badRequest, validationFailed } from "../utils/AppError.js";
import { toUserDTO } from "../utils/toDto.js";
import { auditService } from "../services/auditService.js";

export function signToken(user) {
  return jwt.sign(
    { sub: user.userId, name: user.name, role: user.role, tv: user.tokenVersion ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
  );
}

export const authController = {
  async login(req, res, next) {
    try {
      const { username, password } = req.body || {};
      if (!username || !password) {
        return next(badRequest("Username and password are required."));
      }

      const user = await User.findOne({ username: String(username).trim().toLowerCase() });
      const passwordOk = !!user && (await bcrypt.compare(String(password), user.passwordHash));
      const ok = passwordOk && user.active;
      if (!ok) {
        // Same message for unknown user / wrong password / inactive (no account probing)
        await auditService.log({
          eventType: "LOGIN_FAILED",
          details: { username: String(username).slice(0, 60), reason: !user ? "UNKNOWN_USER" : !user.active ? "INACTIVE" : "BAD_PASSWORD" }
        });
        return next(unauthorized("Invalid username or password."));
      }

      user.lastLoginAt = new Date();
      await user.save();
      await auditService.log({ eventType: "LOGIN", actor: { userId: user.userId, name: user.name, role: user.role } });

      res.status(200).json({ token: signToken(user), user: toUserDTO(user) });
    } catch (err) {
      next(err);
    }
  },

  async me(req, res, next) {
    try {
      const user = await User.findOne({ userId: req.user.userId });
      if (!user || !user.active) {
        return next(unauthorized("User not found or inactive."));
      }
      res.status(200).json({ user: toUserDTO(user) });
    } catch (err) {
      next(err);
    }
  },

  // POST /auth/signup - public sign-up: creates an ACTIVE account and signs the person in.
  // Same validation as admin-created users; System Administrator cannot be chosen.
  async signup(req, res, next) {
    try {
      const parsed = signupSchema.safeParse(req.body || {});
      if (!parsed.success) return next(validationFailed(zodToDetails(parsed.error)));
      const { username, name, email, requestedRole, password } = parsed.data;

      const errors = [];
      if (await User.exists({ username })) errors.push({ field: "username", ruleId: "USER", message: `Username ${username} is already taken.` });
      if (await User.exists({ email })) errors.push({ field: "email", ruleId: "USER", message: "An account with this email already exists." });
      if (errors.length) return next(validationFailed(errors));

      const user = await User.create({
        userId: await nextId("user", "U", 4),
        username, name, email, role: requestedRole,
        passwordHash: await bcrypt.hash(password, 10),
        passwordChangedAt: new Date(),
        lastLoginAt: new Date(),
        active: true,
        createdBy: "self-signup"
      });
      await auditService.log({ eventType: "USER_CREATED", actor: { userId: user.userId, name: user.name, role: user.role },
        details: { userId: user.userId, username, role: user.role, via: "SIGNUP" } });
      res.status(201).json({ token: signToken(user), user: toUserDTO(user) });
    } catch (err) {
      if (err?.code === 11000) return next(validationFailed([{ field: "username", ruleId: "USER", message: "Username is already taken." }]));
      next(err);
    }
  },

  // POST /auth/change-password - any signed-in user changes their own password
  async changePassword(req, res, next) {
    try {
      const parsed = changePasswordSchema.safeParse(req.body || {});
      if (!parsed.success) return next(validationFailed(zodToDetails(parsed.error)));
      const { currentPassword, newPassword } = parsed.data;

      const user = await User.findOne({ userId: req.user.userId });
      if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
        return next(validationFailed([{ field: "currentPassword", ruleId: "AUTH", message: "Current password is incorrect." }]));
      }
      if (await bcrypt.compare(newPassword, user.passwordHash)) {
        return next(validationFailed([{ field: "newPassword", ruleId: "AUTH", message: "New password must be different from the current one." }]));
      }

      user.passwordHash = await bcrypt.hash(newPassword, 10);
      user.passwordChangedAt = new Date();
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;   // sign out other sessions
      await user.save();
      await auditService.log({ eventType: "PASSWORD_CHANGED", actor: req.user, details: { userId: user.userId } });

      // New token so this session continues
      res.status(200).json({ token: signToken(user), user: toUserDTO(user) });
    } catch (err) {
      next(err);
    }
  }
};
