import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authController } from "../controllers/authController.js";
import { auth } from "../middleware/auth.js";

const router = Router();

// Brute-force guard: only FAILED attempts count, so a demo with many logins is not blocked
const limiter = (max, message) => rateLimit({
  windowMs: 60 * 1000,
  max,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message } }
});

router.post("/login", limiter(10, "Too many failed sign-in attempts. Try again in a minute."), authController.login);
// Signup: max 5 requests per minute per address, successful ones included (stops scripted sign-ups)
router.post("/signup", rateLimit({ windowMs: 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many sign-up attempts. Try again in a minute." } } }), authController.signup);
router.get("/me", auth, authController.me);
router.post("/change-password", auth, limiter(5, "Too many attempts. Try again in a minute."), authController.changePassword);

export default router;
