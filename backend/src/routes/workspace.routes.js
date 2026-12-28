const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const { requireVerifiedEmail } = require("../middlewares/verified.middleware");
const { requireWorkspaceRole } = require("../middlewares/role.middleware");
const {
  createWorkspace,
  getMyWorkspaces,
  getWorkspaceById,
  updateMemberRole,
  removeMember,
} = require("../controllers/workspace.controller");

const router = express.Router();

// Every workspace route requires login AND a verified email.
// Future invite acceptance and auto-join routes must also apply requireVerifiedEmail.
router.use(authMiddleware, requireVerifiedEmail);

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
