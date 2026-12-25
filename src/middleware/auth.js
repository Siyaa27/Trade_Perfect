import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { unauthorized } from "../utils/AppError.js";

// Verifies the JWT AND re-checks the user in the database on every request,
// so a deactivated user, a role change or a password reset takes effect at once.
export async function auth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(unauthorized("Missing or invalid token."));
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
  } catch {
    return next(unauthorized("Session expired. Please sign in again."));
  }

  try {
    const user = await User.findOne(
      { userId: decoded.sub },
      { userId: 1, name: 1, role: 1, active: 1, tokenVersion: 1 }
    ).lean();
    if (!user || !user.active) return next(unauthorized("Your account is inactive. Contact the System Administrator."));
    if ((user.tokenVersion ?? 0) !== (decoded.tv ?? 0)) {
      return next(unauthorized("Your access was changed. Please sign in again."));
    }
    req.user = { userId: user.userId, name: user.name, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}
