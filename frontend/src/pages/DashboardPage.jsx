import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Alert } from "../components/Alert";
import { CreateWorkspaceModal } from "../components/CreateWorkspaceModal";
import { apiRequest } from "../lib/api";
import { useAuth } from "../context/AuthContext";

const ROLE_STYLES = {
  ADMIN: "border-navy bg-navy text-white",
  MEMBER: "border-brand-line bg-brand-soft text-brand",
  VIEWER: "border-line bg-surface-raised text-ink-muted",
};

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, logout, refreshUser } = useAuth();

  const [workspaces, setWorkspaces] = useState([]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [selectedWorkspace, setSelectedWorkspace] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [busyMemberId, setBusyMemberId] = useState(null);

  const handlePossibleUnverified = useCallback(
    async (err) => {
      if (err.status === 401) {
        navigate("/login", { replace: true });
        return true;
      }
      if (err.status === 403) {
        const refreshed = await refreshUser();
        if (refreshed && !refreshed.emailVerified) {
          navigate("/verify-otp", {
            replace: true,
            state: {
              email: refreshed.email,
              notice: "Please verify your email address to access your workspaces.",
            },
          });
          return true;
        }
      }
      return false;
    },
    [navigate, refreshUser]
  );

  const fetchWorkspaces = useCallback(async () => {
    setLoadingWorkspaces(true);
    setError("");
    try {
      const data = await apiRequest("/api/workspaces");
      setWorkspaces(data?.workspaces || []);
    } catch (err) {
      const redirected = await handlePossibleUnverified(err);
      if (!redirected) setError(err.message);
    } finally {
      setLoadingWorkspaces(false);
    }
  }, [handlePossibleUnverified]);

  useEffect(() => {
    fetchWorkspaces();
  }, [fetchWorkspaces]);

  const openCreateModal = useCallback(() => {
    setCreateError("");
    setShowCreate(true);
  }, []);

  const closeCreateModal = useCallback(() => {
    setCreateError("");
    setShowCreate(false);
  }, []);

  async function handleCreateWorkspace(rawName) {
    setCreateError("");
    setFeedback("");

    const trimmed = rawName.trim();
    if (trimmed.length < 2) {
      setCreateError("Workspace name must be at least 2 characters.");
      return;
    }

    setCreating(true);
    try {
      const data = await apiRequest("/api/workspaces", {
        method: "POST",
        body: { name: trimmed },
      });
      const created = data.workspace;
      setWorkspaces((prev) => [{ ...created, memberCount: 1 }, ...prev]);
      setShowCreate(false);
      setFeedback(`Workspace "${created.name}" created.`);
      openWorkspace(created.id);
    } catch (err) {
      const redirected = await handlePossibleUnverified(err);
      if (!redirected) setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function openWorkspace(workspaceId) {
    setLoadingDetail(true);
    setDetailError("");
    try {
      const data = await apiRequest(`/api/workspaces/${workspaceId}`);
      setSelectedWorkspace(data.workspace);
    } catch (err) {
      const redirected = await handlePossibleUnverified(err);
      if (!redirected) setDetailError(err.message);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleRoleChange(memberId, newRole) {
    if (!selectedWorkspace) return;
    setDetailError("");
    setFeedback("");
    setBusyMemberId(memberId);

    try {
      await apiRequest(
        `/api/workspaces/${selectedWorkspace.id}/members/${memberId}/role`,
        {
          method: "PATCH",
          body: { role: newRole },
        }
      );
      setFeedback("Member role updated.");
      await openWorkspace(selectedWorkspace.id);
      await fetchWorkspaces();
    } catch (err) {
      const redirected = await handlePossibleUnverified(err);
      if (!redirected) setDetailError(err.message);
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleRemoveMember(member) {
    if (!selectedWorkspace) return;
    setDetailError("");
    setFeedback("");
    setBusyMemberId(member.id);

    try {
      await apiRequest(
        `/api/workspaces/${selectedWorkspace.id}/members/${member.id}`,
        { method: "DELETE" }
      );
      setFeedback(`Removed ${member.name} from ${selectedWorkspace.name}.`);
      await openWorkspace(selectedWorkspace.id);
      await fetchWorkspaces();
    } catch (err) {
      const redirected = await handlePossibleUnverified(err);
      if (!redirected) setDetailError(err.message);
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleLogout() {
    await logout();
    navigate("/", { replace: true });
  }

  const firstName = user?.name?.split(" ")[0] || "there";

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-4">
            <Brand to="/dashboard" />
            <span className="hidden rounded-md border border-line bg-surface-raised px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-subtle sm:inline-block">
              Console
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-lg border border-line bg-surface-raised px-3 py-1.5 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-success-ink" aria-hidden="true" />
              <span className="text-[13px] font-medium text-navy">{user?.name}</span>
              <span className="font-mono text-[11px] text-ink-subtle">{user?.email}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3.5 text-[13px] font-medium text-navy transition-colors hover:border-navy"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Sub-header banner */}
      <div className="border-b border-line bg-surface bg-tech-grid">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-5 px-5 py-10 sm:flex-row sm:items-end sm:px-8">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-navy">
              <span className="h-1.5 w-1.5 rounded-full bg-success-ink" />
              Email verified
            </p>
            <h1 className="mt-3 text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] text-navy sm:text-[42px]">
              Welcome,{" "}
              <span className="font-serif text-[1.12em] font-normal italic text-brand">
                {firstName}
              </span>
            </h1>
            <p className="mt-2 max-w-xl text-[14.5px] text-ink-muted">
              Manage TeamSync workspaces, server-enforced roles, and upcoming IntelliDocs access.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-brand px-4 text-[13.5px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover"
          >
            + New workspace
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        {/* Inline Alerts */}
        {(feedback || error) && (
          <div className="mb-6 space-y-2.5">
            {feedback && <Alert variant="success">{feedback}</Alert>}
            {error && <Alert variant="error">{error}</Alert>}
          </div>
        )}

        {/* Two Core Modules Strip */}
        <section className="mb-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-2">
          <div className="bg-surface p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-subtle">
                Module 01 · TeamSync
              </span>
              <span className="rounded-md border border-success-line bg-success-bg px-2 py-0.5 font-mono text-[10px] font-medium text-success-ink">
                ACTIVE
              </span>
            </div>
            <h2 className="mt-2.5 text-[19px] font-semibold tracking-[-0.02em] text-navy">
              Workspaces &amp; Roles
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
              Scoped teams with server-enforced Admin, Member, and Viewer permissions and
              last-admin guardrails.
            </p>
          </div>

          <div className="bg-surface-raised p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-subtle">
                Module 02 · IntelliDocs AI
              </span>
              <span className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-ink-subtle">
                PHASE 2
              </span>
            </div>
            <h2 className="mt-2.5 text-[19px] font-semibold tracking-[-0.02em] text-navy">
              Unified Document Library
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
              Upload workspace PDFs once and ask plain-language questions answered strictly with
              page citations.
            </p>
          </div>
        </section>

        {/* Workspaces List + Detail Panel */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-navy">Your workspaces</h2>
              <span className="font-mono text-[11.5px] text-ink-subtle">
                {workspaces.length} total
              </span>
            </div>

            {loadingWorkspaces ? (
              <div className="space-y-2.5">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-20 animate-pulse rounded-xl border border-line bg-surface"
                  />
                ))}
              </div>
            ) : workspaces.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center">
                <p className="text-[16px] font-semibold text-navy">No workspaces yet</p>
                <p className="mt-1.5 text-[13.5px] text-ink-muted">
                  Create your first workspace to manage members and roles.
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-[13px] font-medium text-white transition-colors hover:bg-brand-hover"
                >
                  Create workspace
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {workspaces.map((ws) => {
                  const isActive = selectedWorkspace?.id === ws.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => openWorkspace(ws.id)}
                      className={`w-full rounded-xl border p-4 text-left transition-all ${
                        isActive
                          ? "border-brand bg-brand-soft/45 shadow-soft"
                          : "border-line bg-surface hover:border-line-strong"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-[15.5px] font-semibold text-navy">
                            {ws.name}
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-ink-subtle">
                            {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"} ·{" "}
                            {formatDate(ws.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] ${
                            ROLE_STYLES[ws.myRole] || ROLE_STYLES.VIEWER
                          }`}
                        >
                          {ws.myRole}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail Panel */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-line bg-surface shadow-soft">
              {loadingDetail ? (
                <div className="flex h-52 items-center justify-center">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
                </div>
              ) : !selectedWorkspace ? (
                <div className="flex h-52 flex-col items-center justify-center p-6 text-center">
                  <p className="text-[16px] font-semibold text-navy">Select a workspace</p>
                  <p className="mt-1 max-w-xs text-[13.5px] text-ink-muted">
                    Choose a workspace on the left to inspect its member directory and permissions.
                  </p>
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-surface-raised px-5 py-4 sm:px-6">
                    <div>
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-subtle">
                        Workspace details
                      </p>
                      <h3 className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] text-navy">
                        {selectedWorkspace.name}
                      </h3>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-subtle">
                        Created {formatDate(selectedWorkspace.createdAt)} ·{" "}
                        {selectedWorkspace.members?.length || 0} members
                      </p>
                    </div>
                    <span
                      className={`rounded-md border px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] ${
                        ROLE_STYLES[selectedWorkspace.myRole] || ROLE_STYLES.VIEWER
                      }`}
                    >
                      Your role: {selectedWorkspace.myRole}
                    </span>
                  </div>

                  <div className="p-5 sm:p-6">
                    {detailError && (
                      <Alert variant="error" className="mb-4">
                        {detailError}
                      </Alert>
                    )}

                    <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                      {selectedWorkspace.members?.map((member) => {
                        const isAdmin = selectedWorkspace.myRole === "ADMIN";
                        const isBusy = busyMemberId === member.id;
                        const isSelf = member.id === user?.id;

                        return (
                          <div
                            key={member.id}
                            className="flex flex-col justify-between gap-3 bg-surface px-4 py-3 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[14px] font-medium text-navy">
                                {member.name}
                                {isSelf && (
                                  <span className="ml-2 font-mono text-[10.5px] text-ink-subtle">
                                    (you)
                                  </span>
                                )}
                              </p>
                              <p className="truncate font-mono text-[11.5px] text-ink-subtle">
                                {member.email}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              {isAdmin ? (
                                <>
                                  <select
                                    aria-label={`Role for ${member.name}`}
                                    value={member.role}
                                    disabled={isBusy}
                                    onChange={(e) => handleRoleChange(member.id, e.target.value)}
                                    className="h-8 rounded-md border border-line-strong bg-surface-raised px-2.5 font-mono text-[11px] font-medium text-navy outline-none transition-colors focus:border-brand disabled:opacity-60"
                                  >
                                    <option value="ADMIN">ADMIN</option>
                                    <option value="MEMBER">MEMBER</option>
                                    <option value="VIEWER">VIEWER</option>
                                  </select>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRemoveMember(member)}
                                    className="inline-flex h-8 items-center justify-center rounded-md border border-danger-line bg-danger-bg px-3 text-[12px] font-medium text-danger-ink transition-opacity hover:opacity-85 disabled:opacity-50"
                                  >
                                    Remove
                                  </button>
                                </>
                              ) : (
                                <span
                                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${
                                    ROLE_STYLES[member.role] || ROLE_STYLES.VIEWER
                                  }`}
                                >
                                  {member.role}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {selectedWorkspace.myRole === "ADMIN" && (
                      <p className="mt-4 font-mono text-[11px] text-ink-subtle">
                        GUARDRAIL: The final Admin in a workspace cannot be demoted or removed.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <CreateWorkspaceModal
        open={showCreate}
        onClose={closeCreateModal}
        onCreate={handleCreateWorkspace}
        creating={creating}
        error={createError}
      />
    </div>
  );
}
