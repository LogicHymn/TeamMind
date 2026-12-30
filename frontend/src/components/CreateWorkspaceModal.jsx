import { useEffect, useRef, useState } from "react";
import { Alert } from "./Alert";

export function CreateWorkspaceModal({
  open,
  onClose,
  onCreate,
  creating = false,
  error = "",
}) {
  const [name, setName] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setName("");

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    function handleKeyDown(e) {
      if (e.key === "Escape" && !creating) {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, creating, onClose]);

  if (!open) return null;

  function handleSubmit(e) {
    e.preventDefault();
    onCreate(name);
  }

  function handleBackdropClick(e) {
    if (e.target === e.currentTarget && !creating) {
      onClose();
    }
  }

  const trimmedLength = name.trim().length;
  const isValid = trimmedLength >= 2 && trimmedLength <= 100;

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-navy/35 p-4 backdrop-blur-[3px] sm:p-6"
      onMouseDown={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-workspace-title"
    >
      <div className="modal-panel-in w-full max-w-[540px] overflow-hidden rounded-xl border border-line-strong/80 bg-surface shadow-[0_24px_70px_-18px_rgba(15,31,61,0.28)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-brand-line bg-brand-soft text-brand">
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <path d="M17.5 14v7M14 17.5h7" />
              </svg>
            </span>

            <div>
              <h2
                id="create-workspace-title"
                className="text-[18px] font-semibold tracking-[-0.02em] text-navy"
              >
                Create a new workspace
              </h2>
              <p className="mt-0.5 text-[13.5px] leading-snug text-ink-muted">
                Organize team members, roles, tasks, and grounded docs in one place.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={creating}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-canvas hover:text-navy disabled:opacity-50"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit}>
          <div className="space-y-5 px-6 py-5">
            {error && <Alert variant="error">{error}</Alert>}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="modal-workspace-name"
                  className="text-[13px] font-medium text-navy"
                >
                  Workspace name
                </label>
                <span className="font-mono text-[10.5px] text-ink-subtle">
                  {name.length}/100
                </span>
              </div>
              <input
                ref={inputRef}
                id="modal-workspace-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                disabled={creating}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Backend Team, Product Design, Launch Squad"
                className="h-11 w-full rounded-lg border border-line-strong/80 bg-surface-raised px-3.5 text-[14.5px] text-navy placeholder:text-ink-subtle/70 outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15 disabled:opacity-60"
              />
              <p className="mt-1.5 text-[12px] text-ink-subtle">
                Choose a short, recognizable name your teammates will see across TeamMind.
              </p>
            </div>

            {/* Role cards explaining workspace defaults (echoes reference modal layout) */}
            <div>
              <p className="mb-2 text-[13px] font-medium text-navy">
                Role permissions included
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-lg border border-brand bg-brand-soft/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-navy">ADMIN</span>
                    <span className="font-mono text-[10px] font-medium text-brand">YOU</span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-snug text-ink-muted">
                    Full access, manage roles &amp; members.
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-surface-raised p-3">
                  <span className="font-mono text-[11px] font-semibold text-navy">MEMBER</span>
                  <p className="mt-1 text-[11.5px] leading-snug text-ink-muted">
                    Collaborate on tasks &amp; workspace docs.
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-surface-raised p-3">
                  <span className="font-mono text-[11px] font-semibold text-navy">VIEWER</span>
                  <p className="mt-1 text-[11.5px] leading-snug text-ink-muted">
                    Read-only access enforced by server.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Bar */}
          <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-line bg-surface-raised px-6 py-4 sm:flex-row sm:items-center">
            <div className="inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-muted sm:justify-start">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              <span>Creator assigned as ADMIN</span>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={creating}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-[13.5px] font-medium text-navy transition-colors hover:border-navy disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !isValid}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-[13.5px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover disabled:opacity-55"
              >
                {creating ? "Creating…" : "Create workspace"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
