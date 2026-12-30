import { Link } from "react-router-dom";
import { Brand } from "./Brand";

export function AuthLayout({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
  maxWidth = "max-w-[430px]",
}) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-canvas bg-tech-grid">
      {/* Subtle halftone circle accent echoing pengon.dev */}
      <div
        aria-hidden="true"
        className="halftone-circle pointer-events-none fixed left-1/2 top-[-140px] h-[520px] w-[520px] -translate-x-1/2 opacity-60"
      />

      <header className="relative z-10 border-b border-line/80 bg-surface/85 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
          <Brand />
          <Link
            to="/"
            className="font-mono text-[12px] text-ink-muted transition-colors hover:text-navy"
          >
            ← Back to site
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 py-12 sm:py-16">
        <div className={`w-full ${maxWidth} animate-fade-up`}>
          <div className="mb-7 text-center">
            {eyebrow && (
              <p className="mb-2.5 inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-navy">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {eyebrow}
              </p>
            )}
            <h1 className="text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-navy sm:text-[36px]">
              {title}
            </h1>
            {subtitle && (
              <p className="mx-auto mt-2.5 max-w-sm text-[14.5px] leading-relaxed text-ink-muted">
                {subtitle}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
            {children}
          </div>

          {footer && (
            <div className="mt-5 text-center text-[13.5px] text-ink-muted">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
