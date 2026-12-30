const STYLES = {
  error: "bg-danger-bg border-danger-line text-danger-ink",
  success: "bg-success-bg border-success-line text-success-ink",
  warning: "bg-warn-bg border-warn-line text-warn-ink",
  info: "bg-brand-soft border-brand-line text-navy",
};

export function Alert({ variant = "info", title, children, className = "" }) {
  if (!children && !title) return null;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`rounded-lg border px-3.5 py-2.5 text-[13.5px] leading-relaxed ${STYLES[variant]} ${className}`}
    >
      {title && <p className="mb-0.5 font-medium">{title}</p>}
      {children && <div>{children}</div>}
    </div>
  );
}
