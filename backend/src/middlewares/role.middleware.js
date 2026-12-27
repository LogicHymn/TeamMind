const { prisma } = require("../config/db");

// Middleware factory: checks user's role in the requested workspace
function requireWorkspaceRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const { workspaceId } = req.params;

      if (!workspaceId) {
        return res.status(400).json({
          error: "Workspace ID is required",
        });
      }

      const membership = await prisma.membership.findUnique({
        where: {
          userId_workspaceId: {
            userId: req.user.id,
            workspaceId,
          },
        },
      });

      if (!membership) {
        return res.status(403).json({
          error: "You are not a member of this workspace",
        });
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(membership.role)) {
        return res.status(403).json({
          error: "You do not have permission to perform this action",
        });
      }

      req.membership = membership;
      next();
    } catch (error) {
      console.error("Role middleware error:", error);
      return res.status(500).json({
        error: "Internal server error",
      });
    }
  };
}

module.exports = { requireWorkspaceRole };
