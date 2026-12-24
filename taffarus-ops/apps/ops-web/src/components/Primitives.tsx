import type { ButtonHTMLAttributes, ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export interface MetricItem {
  label: string;
  value: string | number;
  meta?: string;
}

export function MetricStrip({ items }: { items: MetricItem[] }) {
  return (
    <section className="metric-strip">
      {items.map((item) => (
        <div key={item.label} className="metric-item">
          <span className="metric-label">{item.label}</span>
          <span className="metric-value tabular">{item.value}</span>
          {item.meta && <span className="metric-meta tabular">{item.meta}</span>}
        </div>
      ))}
    </section>
  );
}

export function Button({
  variant = "secondary",
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
}) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({
  variant = "muted",
  children,
}: {
  variant?: "solid" | "muted" | "plain";
  children: ReactNode;
}) {
  return <span className={`badge badge-${variant}`}>{children}</span>;
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="switch"
      data-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  );
}
