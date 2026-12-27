const { z } = require("zod");
const { prisma } = require("../config/db");

const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(100, "Workspace name must be at most 100 characters"),
});

const updateRoleSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER", "VIEWER"]),
});

// POST /api/workspaces — create workspace and make creator ADMIN
async function createWorkspace(req, res) {
  try {
    const parsed = createWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    // Nested write runs atomically in Prisma (both succeed or neither does)
    const workspace = await prisma.workspace.create({
      data: {
        name: parsed.data.name,
        memberships: {
          create: {
            userId: req.user.id,
            role: "ADMIN",
          },
        },
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
      },
    });

    return res.status(201).json({
      message: "Workspace created successfully",
      workspace: {
        ...workspace,
        myRole: "ADMIN",
      },
    });
  } catch (error) {
    console.error("Create workspace error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// GET /api/workspaces — list only workspaces the logged-in user belongs to
async function getMyWorkspaces(req, res) {
  try {
    const memberships = await prisma.membership.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" },
      select: {
        role: true,
        createdAt: true,
        workspace: {
          select: {
            id: true,
            name: true,
            createdAt: true,
            _count: {
              select: { memberships: true },
            },
          },
        },
      },
    });

    const workspaces = memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      myRole: m.role,
      memberCount: m.workspace._count.memberships,
      createdAt: m.workspace.createdAt,
    }));

    return res.status(200).json({ workspaces });
  } catch (error) {
    console.error("Get workspaces error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// GET /api/workspaces/:workspaceId — workspace details + member list
async function getWorkspaceById(req, res) {
  try {
    const { workspaceId } = req.params;

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        createdAt: true,
        memberships: {
          orderBy: { createdAt: "asc" },
          select: {
            role: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!workspace) {
      return res.status(404).json({
        error: "Workspace not found",
      });
    }

    return res.status(200).json({
      workspace: {
        id: workspace.id,
        name: workspace.name,
        myRole: req.membership.role,
        createdAt: workspace.createdAt,
        members: workspace.memberships.map((m) => ({
          ...m.user,
          role: m.role,
          joinedAt: m.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error("Get workspace error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// PATCH /api/workspaces/:workspaceId/members/:userId/role — ADMIN only
async function updateMemberRole(req, res) {
  try {
    const { workspaceId, userId } = req.params;

    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const newRole = parsed.data.role;

    const target = await prisma.membership.findUnique({
      where: {
        userId_workspaceId: { userId, workspaceId },
      },
    });

    if (!target) {
      return res.status(404).json({
        error: "Member not found in this workspace",
      });
    }

    // Guardrail: never allow demoting the last ADMIN
    if (target.role === "ADMIN" && newRole !== "ADMIN") {
      const adminCount = await prisma.membership.count({
        where: { workspaceId, role: "ADMIN" },
      });

      if (adminCount <= 1) {
        return res.status(400).json({
          error: "Cannot demote the last admin of the workspace",
        });
      }
    }

    const updated = await prisma.membership.update({
      where: { id: target.id },
      data: { role: newRole },
      select: {
        userId: true,
        workspaceId: true,
        role: true,
      },
    });

    return res.status(200).json({
      message: "Member role updated successfully",
      member: updated,
    });
  } catch (error) {
    console.error("Update member role error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// DELETE /api/workspaces/:workspaceId/members/:userId — ADMIN only
async function removeMember(req, res) {
  try {
    const { workspaceId, userId } = req.params;

    const target = await prisma.membership.findUnique({
      where: {
        userId_workspaceId: { userId, workspaceId },
      },
    });

    if (!target) {
      return res.status(404).json({
        error: "Member not found in this workspace",
      });
    }

    // Guardrail: never allow removing the last ADMIN
    if (target.role === "ADMIN") {
      const adminCount = await prisma.membership.count({
        where: { workspaceId, role: "ADMIN" },
      });

      if (adminCount <= 1) {
        return res.status(400).json({
          error: "Cannot remove the last admin of the workspace",
        });
      }
    }

    await prisma.membership.delete({
      where: { id: target.id },
    });

    return res.status(200).json({
      message: "Member removed successfully",
    });
  } catch (error) {
    console.error("Remove member error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

module.exports = {
  createWorkspace,
  getMyWorkspaces,
  getWorkspaceById,
  updateMemberRole,
  removeMember,
};
