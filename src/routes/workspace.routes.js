const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const { requireWorkspaceRole } = require("../middlewares/role.middleware");
const {
  createWorkspace,
  getMyWorkspaces,
  getWorkspaceById,
  updateMemberRole,
  removeMember,
} = require("../controllers/workspace.controller");

const router = express.Router();

// Every workspace route requires login first
router.use(authMiddleware);

router.post("/", createWorkspace);
router.get("/", getMyWorkspaces);
router.get(
  "/:workspaceId",
  requireWorkspaceRole("ADMIN", "MEMBER", "VIEWER"),
  getWorkspaceById
);
router.patch(
  "/:workspaceId/members/:userId/role",
  requireWorkspaceRole("ADMIN"),
  updateMemberRole
);
router.delete(
  "/:workspaceId/members/:userId",
  requireWorkspaceRole("ADMIN"),
  removeMember
);

module.exports = router;
