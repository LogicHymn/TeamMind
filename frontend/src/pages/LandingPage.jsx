import { useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "../components/Navbar";
import { Brand } from "../components/Brand";
import { useAuth } from "../context/AuthContext";

const FEATURES = [
  {
    code: "01",
    tag: "LIVE · PHASE 1",
    title: "TeamSync Workspaces",
    description:
      "Server-enforced Admin, Member, and Viewer roles inside scoped workspaces. Viewers remain strictly read-only, and the last Admin can never be removed or demoted.",
    points: [
      "Email/password + Google OAuth auto-linking",
      "6-digit OTP verification & token revocation",
      "Clean member directory with live role controls",
    ],
  },
  {
    code: "02",
    tag: "PLANNED · PHASE 2",
    title: "IntelliDocs RAG Engine",
    description:
      "One unified document library for every workspace. Ask questions in plain language and get answers strictly from permitted passages — or an honest “I don’t know.”",
    points: [
      "Async PDF parsing, chunking & embeddings",
      "Permission-filtered pgvector similarity search",
      "Exact doc name, page number & source passage",
    ],
  },
  {
    code: "03",
    tag: "ARCHITECTURE",
    title: "Invites & Guardrails",
    description:
      "Invite teammates by email or expiring, revocable link. Invite links never assign Admin, and concurrent edits are protected with versioned optimistic locking.",
    points: [
      "Expiring & revocable shareable invite links",
      "Auto-join flow for invited unverified users",
      "Cursor-paginated activity logs & audit trail",
    ],
  },
];

const PIPELINE = [
  {
    step: "STEP 01",
    title: "Upload once",
    body: "Drop PDFs and specs into the single Workspace Document Library. No duplicate indexing or mismatched permissions.",
  },
  {
    step: "STEP 02",
    title: "Parse & embed",
    body: "A background worker splits text page by page with overlap and stores vector embeddings in PostgreSQL via pgvector.",
  },
  {
    step: "STEP 03",
    title: "Retrieve & cite",
    body: "Queries filter strictly to documents the caller can view and return grounded answers with exact source citations.",
  },
];

const GUARANTEES = [
  {
    key: "ACCESS_CONTROL",
    title: "Server-side RBAC",
    body: "Every workspace route verifies auth, email verification, and membership role on the server.",
  },
  {
    key: "AUTH_HARDENING",
    title: "Token revocation",
    body: "Password resets increment tokenVersion to invalidate old JWT cookies immediately.",
  },
  {
    key: "RATE_LIMITS",
    title: "Brute-force protection",
    body: "Per-IP and per-email rate limits, atomic lockouts, and 60s OTP resend cooldowns.",
  },
  {
    key: "NO_HALLUCINATION",
    title: "Verifiable sources",
    body: "IntelliDocs cites document, page, and excerpt — and refuses to guess when evidence is absent.",
  },
];

const FAQS = [
  {
    q: "What happens if I sign up with email/password and later use Google?",
    a: "TeamMind links both methods to a single account when the email matches. Unverified pre-registered accounts are safely cleared and verified during Google sign-in to prevent takeover.",
  },
  {
    q: "Can a shareable invite link ever grant Admin privileges?",
    a: "No. Invite links expire, can be revoked at any time, and strictly assign Member or Viewer roles — never Admin.",
  },
  {
    q: "Why does TeamMind use a single unified document library?",
    a: "Keeping one library avoids duplicate uploads, double indexing costs, and inconsistent access permissions between tasks and IntelliDocs AI.",
  },
  {
    q: "What is ready to use right now?",
    a: "Phase 1 auth and workspace foundations are live: registration with OTP verification, login with lockout, Google OAuth linking, forgot/reset password, and TeamSync workspace & role management.",
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      {/* Hero with architectural grid & halftone dot circle */}
      <section className="relative overflow-x-clip border-b border-line bg-tech-grid pb-16 pt-16 sm:pb-24 sm:pt-24">
        <div
          aria-hidden="true"
          className="halftone-circle pointer-events-none absolute right-[-120px] top-[-90px] h-[440px] w-[440px] opacity-75 sm:right-[4%] sm:h-[520px] sm:w-[520px]"
        />
        <div
          aria-hidden="true"
          className="halftone-circle pointer-events-none absolute bottom-[-160px] left-[-140px] h-[360px] w-[360px] opacity-35"
        />

        <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="animate-fade-up mb-6 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-navy shadow-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              <span>TeamSync + IntelliDocs</span>
            </div>

            <h1 className="animate-fade-up-delay-1 text-[42px] font-semibold leading-[1.06] tracking-[-0.035em] text-navy sm:text-[62px] md:text-[70px]">
              Ship together with{" "}
              <span className="font-serif text-[1.12em] font-normal italic tracking-[-0.01em] text-brand">
                verified
              </span>{" "}
              answers.
            </h1>

            <p className="animate-fade-up-delay-2 mx-auto mt-6 max-w-xl text-[16.5px] leading-[1.6] text-ink-muted sm:text-[18px]">
              One minimal workspace for roles, tasks, and a grounded AI knowledge base that cites
              every source — or plainly says “I don’t know.”
            </p>

            <div className="animate-fade-up-delay-2 mt-9 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={user ? (user.emailVerified ? "/dashboard" : "/verify-otp") : "/register"}
                className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-[14.5px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover"
              >
                {user ? "Open dashboard" : "Start a workspace →"}
              </Link>
              <a
                href="#preview"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 text-[14.5px] font-medium text-navy transition-colors hover:border-navy"
              >
                View product preview
              </a>
            </div>
          </div>

          {/* Real Product Preview Framed Window near the fold */}
          <div id="preview" className="mx-auto mt-14 max-w-5xl scroll-mt-24 sm:mt-16">
            <div className="overflow-hidden rounded-xl border border-line-strong/80 bg-surface shadow-card">
              {/* Window Top Bar */}
              <div className="flex items-center justify-between border-b border-line bg-surface-raised px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                </div>
                <div className="rounded-md border border-line bg-surface px-3 py-0.5 font-mono text-[11px] text-ink-subtle">
                  app.teammind.dev / workspace / backend-team
                </div>
                <span className="font-mono text-[10.5px] font-medium text-success-ink">
                  ● VERIFIED
                </span>
              </div>

              {/* Preview Interior */}
              <div className="grid divide-y divide-line md:grid-cols-12 md:divide-x md:divide-y-0">
                {/* TeamSync panel */}
                <div className="p-5 sm:p-6 md:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-subtle">
                        TeamSync · Members &amp; Roles
                      </p>
                      <h3 className="mt-0.5 text-[16px] font-semibold text-navy">
                        Backend Team
                      </h3>
                    </div>
                    <span className="rounded-md border border-brand-line bg-brand-soft px-2 py-0.5 font-mono text-[10.5px] font-medium text-brand">
                      3 members
                    </span>
                  </div>

                  <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                    {[
                      { name: "Vaibhav K.", email: "vaibhav@team.dev", role: "ADMIN", active: true },
                      { name: "Shlok M.", email: "shlok@team.dev", role: "ADMIN", active: true },
                      { name: "Ananya R.", email: "ananya@team.dev", role: "MEMBER", active: false },
                    ].map((row) => (
                      <div
                        key={row.email}
                        className="flex items-center justify-between gap-3 bg-surface px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-navy">{row.name}</p>
                          <p className="truncate font-mono text-[11px] text-ink-subtle">
                            {row.email}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                            row.role === "ADMIN"
                              ? "border-navy bg-navy text-white"
                              : "border-line bg-surface-raised text-ink-muted"
                          }`}
                        >
                          {row.role}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-lg border border-line bg-surface-raised px-3.5 py-2 text-[12px] text-ink-muted">
                    <span className="font-mono text-[11px] text-navy">GUARDRAIL</span>
                    <span>Last workspace Admin cannot be demoted or removed</span>
                  </div>
                </div>

                {/* IntelliDocs panel */}
                <div className="flex flex-col justify-between bg-surface-raised p-5 sm:p-6 md:col-span-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-subtle">
                        IntelliDocs · Q&amp;A
                      </p>
                      <span className="font-mono text-[10px] text-ink-subtle">PHASE 2</span>
                    </div>

                    <div className="rounded-lg border border-line bg-surface p-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
                        Question
                      </p>
                      <p className="mt-1 text-[13.5px] font-medium text-navy">
                        What role do invite links assign by default?
                      </p>
                    </div>

                    <div className="mt-3 rounded-lg border border-brand-line bg-brand-soft p-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-brand">
                        Grounded answer
                      </p>
                      <p className="mt-1 text-[13px] leading-relaxed text-navy">
                        Shareable links only assign <code className="font-mono text-[11.5px]">MEMBER</code>{" "}
                        or <code className="font-mono text-[11.5px]">VIEWER</code> — never{" "}
                        <code className="font-mono text-[11.5px]">ADMIN</code>.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2 font-mono text-[11px] text-ink-muted">
                    <span className="truncate">security-spec.pdf</span>
                    <span className="shrink-0 text-brand">p. 4 · §2.1</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-b border-line bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand">
              Capabilities
            </p>
            <h2 className="mt-2.5 text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-navy sm:text-[42px]">
              Minimal surface.{" "}
              <span className="font-serif text-[1.1em] font-normal italic text-ink-muted">
                Serious engineering
              </span>{" "}
              underneath.
            </h2>
          </div>

          <div className="mt-12 grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.code} className="flex flex-col bg-surface p-7 sm:p-8">
                <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.12em]">
                  <span className="text-brand">{f.tag}</span>
                  <span className="text-ink-subtle">{f.code}</span>
                </div>
                <h3 className="mt-4 text-[20px] font-semibold tracking-[-0.02em] text-navy">
                  {f.title}
                </h3>
                <p className="mt-2.5 flex-1 text-[14.5px] leading-relaxed text-ink-muted">
                  {f.description}
                </p>
                <ul className="mt-6 space-y-2 border-t border-line pt-5 text-[13px] text-ink">
                  {f.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-b border-line bg-canvas bg-tech-grid py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand">
              Pipeline
            </p>
            <h2 className="mt-2.5 text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-navy sm:text-[42px]">
              How answers stay{" "}
              <span className="font-serif text-[1.1em] font-normal italic text-ink-muted">
                honest
              </span>
            </h2>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {PIPELINE.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-line bg-surface p-6 shadow-soft"
              >
                <span className="inline-block rounded-md border border-line bg-surface-raised px-2 py-0.5 font-mono text-[10.5px] font-medium text-navy">
                  {item.step}
                </span>
                <h3 className="mt-4 text-[18px] font-semibold tracking-[-0.015em] text-navy">
                  {item.title}
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Guarantees */}
      <section id="guarantees" className="border-b border-line bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand">
                Security
              </p>
              <h2 className="mt-2.5 text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] text-navy">
                Built for correctness, not demos.
              </h2>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink-muted">
                Auth hardening, anti-enumeration responses, rate limits, and permission checks live
                on the server — never just in the UI.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
              {GUARANTEES.map((g) => (
                <div
                  key={g.key}
                  className="rounded-xl border border-line bg-surface-raised p-5"
                >
                  <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-brand">
                    {g.key}
                  </p>
                  <h3 className="mt-2 text-[16px] font-semibold text-navy">{g.title}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">{g.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-b border-line bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <div className="mb-10 text-center">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand">
              FAQ
            </p>
            <h2 className="mt-2.5 text-[32px] font-semibold tracking-[-0.03em] text-navy">
              Common questions
            </h2>
          </div>

          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-raised"
                    aria-expanded={isOpen}
                  >
                    <span className="text-[14.5px] font-medium text-navy">{item.q}</span>
                    <span className="shrink-0 font-mono text-[16px] text-ink-subtle">
                      {isOpen ? "−" : "+"}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-[14px] leading-relaxed text-ink-muted">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative overflow-x-clip border-b border-line bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
          <h2 className="text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] text-navy sm:text-[46px]">
            Ready to organize your{" "}
            <span className="font-serif text-[1.12em] font-normal italic text-brand">
              team’s knowledge?
            </span>
          </h2>
          <p className="mx-auto mt-4 max-w-md text-[15.5px] leading-relaxed text-ink-muted">
            Create your first TeamSync workspace in seconds. Secure by default, calm by design.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/register"
              className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-[14.5px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover"
            >
              Create account →
            </Link>
            <Link
              to="/login"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 text-[14.5px] font-medium text-navy transition-colors hover:border-navy"
            >
              Log in
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-canvas py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 sm:flex-row sm:px-8">
          <Brand />
          <p className="font-mono text-[11.5px] text-ink-subtle">
            TeamMind · Collaboration &amp; Grounded RAG
          </p>
        </div>
      </footer>
    </div>
  );
}
