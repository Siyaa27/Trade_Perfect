import { Router } from "express";
import { usersController } from "../controllers/usersController.js";
import { auth } from "../middleware/auth.js";
import { requirePerm } from "../middleware/requirePerm.js";

const router = Router();

router.use(auth);

router.get("/", requirePerm("LIST_USERS"), usersController.list);
router.post("/", requirePerm("MANAGE_USERS"), usersController.create);
router.patch("/:userId", requirePerm("MANAGE_USERS"), usersController.update);
router.post("/:userId/reset-password", requirePerm("MANAGE_USERS"), usersController.resetPassword);

export default router;
