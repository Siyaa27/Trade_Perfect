import { Router } from "express";
import axios from "axios";
import { ML_TARGETS } from "@tradeperfect/shared";
import { auth } from "../middleware/auth.js";
import { requirePerm } from "../middleware/requirePerm.js";
import { AppError } from "../utils/AppError.js";

const router = Router();
router.use(auth);

const meets = (value, { op, value: target }) =>
  op === ">=" ? value >= target : op === ">" ? value > target : op === "<" ? value < target : value <= target;

// GET /api/v1/ml/metrics - model test metrics vs spec targets (FR-MM-001/002/005)
router.get("/metrics", requirePerm("ML_VIEW"), async (req, res, next) => {
  try {
    const r = await axios.get(`${process.env.RISK_URL || "http://localhost:8000"}/internal/v1/ml/metrics`, {
      timeout: 5000, headers: { "X-Internal-Key": process.env.INTERNAL_KEY || "" }
    });
    const test = r.data.test || {};
    const metrics = Object.entries(ML_TARGETS).map(([key, target]) => ({
      key, value: test[key] ?? null, op: target.op, target: target.value,
      pass: test[key] != null && meets(test[key], target)
    }));
    res.status(200).json({ modelVersion: r.data.modelVersion, modelLoaded: r.data.modelLoaded, threshold: r.data.threshold, metrics });
  } catch (err) {
    if (err.response || err.code) return next(new AppError(503, "RISK_SERVICE_DOWN", "Model metrics are unavailable: the risk service is not reachable."));
    next(err);
  }
});

export default router;
