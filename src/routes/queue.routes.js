import { Router } from "express";
import { queueController } from "../controllers/queueController.js";
import { auth } from "../middleware/auth.js";
import { requirePerm } from "../middleware/requirePerm.js";

const router = Router();

router.use(auth);

// Static paths first so they are not read as a :queueId.
// Old /:queueId/assign and /:queueId/resolve were removed: they let an Ops User
// assign or close any item (RBAC hole). Use POST /assign, /resubmit and /:queueId/reject.
router.get("/", requirePerm("VIEW_QUEUE"), queueController.listQueue);
router.get("/stats", requirePerm("VIEW_QUEUE"), queueController.stats);
router.get("/workload", requirePerm("ASSIGN_QUEUE"), queueController.workload);
router.get("/export.csv", requirePerm("VIEW_QUEUE"), queueController.exportQueue);
router.post("/assign", requirePerm("ASSIGN_QUEUE"), queueController.bulkAssign);
router.post("/resubmit", requirePerm("WORK_QUEUE"), queueController.resubmit);

router.get("/:queueId", requirePerm("VIEW_QUEUE"), queueController.getQueueItem);
router.post("/:queueId/resubmit", requirePerm("WORK_QUEUE"), queueController.resubmit);
router.post("/:queueId/reject", requirePerm("WORK_QUEUE"), queueController.reject);

export default router;
