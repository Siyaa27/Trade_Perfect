import "dotenv/config";
import mongoose from "mongoose";
import app from "./app.js";
import { refCache } from "./services/refCache.js";
import { startRescoreJob } from "./services/rescoreJob.js";
import { queueService } from "./services/queueService.js";
import { bulkService } from "./services/bulkService.js";

// Fail fast on missing config instead of failing on the first login
const missing = ["MONGO_URI", "JWT_SECRET", "INTERNAL_KEY"].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing in server/.env: ${missing.join(", ")}`);
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log("MongoDB successfully connected to TradePerfect.");
    
    // Load reference data into in-memory cache (Module N-02)
    await refCache.load();
    setInterval(() => refCache.load(), 5 * 60 * 1000); // Refresh every 5 mins

    // Mark old queue items live/closed for the default queue order
    await queueService.backfill();
    await bulkService.failInterrupted();

    // Re-score PENDING_SCORE trades every 30 s (fail-safe, plan 4.4)
    startRescoreJob();

    app.listen(PORT, () => {
      console.log(`TradePerfect API running on http://localhost:${PORT}`);
      console.log(`Health check: http://localhost:${PORT}/api/v1/health`);
    });
  })
  .catch((err) => {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  });