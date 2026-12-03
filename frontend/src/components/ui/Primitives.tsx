import React, { useEffect, useId, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Info,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../../lib/cn";

type ButtonVariant = "primary" | "secondary" | "danger" | "warning" | "ghost";
type ButtonSize = "sm" | "md" | "md-compact-mobile";

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  "md-compact-mobile": "h-10 min-w-10 px-0 sm:px-4 text-sm",
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-accent hover:bg-accent-hover text-accent-ink font-semibold border border-transparent",
  secondary:
    "bg-surface-elevated hover:bg-surface-inset text-ink border border-edge-strong font-medium",
  danger: "bg-danger hover:bg-danger-hover text-white font-semibold border border-transparent",
  warning: "bg-warn-soft text-warn-text border border-warn-border font-semibold",
  ghost:
    "bg-transparent hover:bg-surface-elevated text-ink-muted hover:text-ink border border-transparent font-medium",
};

/** Return shared Tailwind button class string for use by `<Button>` or `<Link>`. */
export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md transition-[transform,border-color] duration-150 ease-out active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 aria-disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:active:scale-100",
    BUTTON_SIZES[size],
    BUTTON_VARIANTS[variant],
    className
  );
}

/** Accessible button with variant and keyboard-discoverable `aria-disabled` guard. */
export function Button({
  variant = "primary",
  size = "md",
  className,
  onClick,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const isSoftDisabled = props["aria-disabled"] === true || props["aria-disabled"] === "true";
  return (
    <button
      data-slot="button"
      {...props}
      onClick={(e) => {
        if (props.disabled || isSoftDisabled) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={buttonStyles({ variant, size, className })}
    />
  );
}

export type StatusTone = "accent" | "success" | "neutral" | "info" | "warning" | "danger";

const STATUS_TONE_STYLES: Record<StatusTone, string> = {
  accent: "bg-accent-soft text-accent-text border-accent-border",
  success: "bg-success-soft text-success-text border-success-border",
  neutral: "bg-surface-inset text-ink-muted border-edge",
  info: "bg-info-soft text-info-text border-info-border",
  warning: "bg-warn-soft text-warn-text border-warn-border",
  danger: "bg-danger-soft text-danger-text border-danger-border",
};

/** Semantic status pill badge. */
export function StatusBadge({
  tone = "neutral",
  dot = false,
  icon: Icon,
  className,
  children,
}: {
  tone?: StatusTone;
  dot?: boolean;
  icon?: LucideIcon;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      data-slot="status-badge"
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono-tech text-xs font-medium",
        STATUS_TONE_STYLES[tone],
        className
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {Icon && <Icon className="size-3 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

export const Badge = StatusBadge;

/** Unified topbar + overview scan status pill (`Scanning: Active` green or `Scanning: Paused` amber). */
export function ScanStateBadge({ paused, className }: { paused: boolean; className?: string }) {
  return (
    <StatusBadge tone={paused ? "warning" : "success"} dot className={className}>
      {paused ? "Scanning: Paused" : "Scanning: Active"}
    </StatusBadge>
  );
}

export type SeverityLevel = "critical" | "high" | "medium" | "low" | "info";

const SEVERITY_META: Record<SeverityLevel, { label: string; badgeClass: string }> = {
  critical: {
    label: "Critical",
    badgeClass: "bg-sev-critical-soft text-sev-critical-text border-sev-critical-border",
  },
  high: {
    label: "High",
    badgeClass: "bg-sev-high-soft text-sev-high-text border-sev-high-border",
  },
  medium: {
    label: "Medium",
    badgeClass: "bg-sev-medium-soft text-sev-medium-text border-sev-medium-border",
  },
  low: {
    label: "Low",
    badgeClass: "bg-sev-low-soft text-sev-low-text border-sev-low-border",
  },
  info: {
    label: "Info",
    badgeClass: "bg-sev-info-soft text-sev-info-text border-sev-info-border",
  },
};

/** High-contrast finding severity badge with dedicated light/dark tokens. */
export function SeverityBadge({
  severity,
  label,
  className,
}: {
  severity: SeverityLevel;
  label?: string;
  className?: string;
}) {
  const meta = SEVERITY_META[severity];
  return (
    <span
      data-slot="severity-badge"
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono-tech text-xs font-medium",
        meta.badgeClass,
        className
      )}
    >
      {label ?? meta.label}
    </span>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  id: string;
  hint?: string;
  error?: string;
};

/** Labeled text input with hint and accessible validation message. */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, id, hint, error, className, ...props },
  ref
) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div data-slot="field" className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
      >
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        aria-describedby={error ? errorId : hintId}
        {...props}
        className={cn(
          "h-10 w-full rounded-md border border-edge-strong bg-surface-inset px-3 text-sm text-ink placeholder:text-ink-subtle transition-[border-color] duration-150 focus:border-accent",
          className
        )}
      />
      {hint && !error && (
        <p id={hintId} className="text-xs text-ink-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
});

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  id: string;
  hint?: string;
  error?: string;
};

/** Labeled multiline textarea with hint and accessible validation message. */
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, id, hint, error, className, ...props },
  ref
) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div data-slot="field" className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
      >
        {label}
      </label>
      <textarea
        ref={ref}
        id={id}
        aria-describedby={error ? errorId : hintId}
        {...props}
        className={cn(
          "min-h-24 w-full rounded-md border border-edge-strong bg-surface-inset px-3 py-2 text-sm text-ink placeholder:text-ink-subtle transition-[border-color] duration-150 focus:border-accent",
          className
        )}
      />
      {hint && !error && (
        <p id={hintId} className="text-xs text-ink-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
});

/** Labeled native select box with custom chevron alignment. */
export function Select({
  label,
  id,
  hint,
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  id: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="field" className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
      >
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          {...props}
          className={cn(
            "h-10 w-full appearance-none rounded-md border border-edge-strong bg-surface-inset ps-3 pe-9 text-sm text-ink transition-[border-color] duration-150 focus:border-accent",
            className
          )}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle"
          aria-hidden="true"
        />
      </div>
      {hint && <p className="text-xs text-ink-subtle">{hint}</p>}
    </div>
  );
}

/** Elevated card / panel container with optional title, description, action, and footer. */
export function Panel({
  title,
  description,
  action,
  footer,
  className,
  children,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section data-slot="panel" className={cn("vtx-panel rounded-lg p-5 sm:p-6", className)}>
      {(title || action) && (
        <header className="mb-4 flex flex-col gap-3 border-b border-edge pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            {title && <h2 className="text-base font-semibold leading-snug text-ink">{title}</h2>}
            {description && (
              <p className="text-xs sm:text-sm leading-normal text-ink-subtle">{description}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      {children}
      {footer && <footer className="mt-4 border-t border-edge pt-3">{footer}</footer>}
    </section>
  );
}

export const Card = Panel;

/** Consistent page header with title, subtitle, metadata badges, and action group. */
export function PageHeader({
  title,
  subtitle,
  meta,
  actions,
}: {
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header
      data-slot="page-header"
      className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between"
    >
      <div className="min-w-0 flex-1 space-y-2">
        {meta && <div className="flex flex-wrap items-center gap-2">{meta}</div>}
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="max-w-2xl text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}

/** KPI metric card supporting explicit empty states rather than fabricated numbers. */
export function StatCard({
  label,
  icon: Icon,
  value,
  emptyMessage,
  detail,
  children,
  className,
}: {
  label: string;
  icon?: LucideIcon;
  value?: React.ReactNode;
  emptyMessage?: string;
  detail?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="stat-card"
      className={cn("vtx-panel flex flex-col rounded-lg p-4", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech text-xs uppercase text-ink-subtle">{label}</span>
        {Icon && <Icon className="size-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />}
      </div>
      <div className="mt-3 flex-1">
        {value !== undefined ? (
          <div className="font-mono-tech text-xl font-semibold text-ink">{value}</div>
        ) : (
          <p className="text-xs leading-relaxed text-ink-subtle">
            {emptyMessage ?? "No data yet. Verify a domain to start."}
          </p>
        )}
        {children}
      </div>
      {detail && <div className="mt-3 border-t border-edge pt-2 text-xs text-ink-subtle">{detail}</div>}
    </div>
  );
}

/** Onboarding checklist step item supporting done/pending/disabled-soon states. */
export function ChecklistItem({
  stepNumber,
  title,
  description,
  done,
  soon = false,
  to,
  actionLabel,
}: {
  stepNumber: number;
  title: string;
  description?: string;
  done: boolean;
  soon?: boolean;
  to?: string;
  actionLabel?: string;
}) {
  return (
    <li
      data-slot="checklist-item"
      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        {done ? (
          <CheckCircle2
            className="mt-0.5 sm:mt-0 size-4 shrink-0 text-success-text"
            aria-hidden="true"
          />
        ) : (
          <Circle className="mt-0.5 sm:mt-0 size-4 shrink-0 text-ink-subtle" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <p
            className={cn(
              "text-sm leading-snug",
              done ? "text-ink line-through decoration-edge-strong" : "text-ink font-medium"
            )}
          >
            <span className="me-1.5 font-mono-tech text-xs text-ink-subtle">
              {String(stepNumber).padStart(2, "0")}.
            </span>
            {title}
          </p>
          {description && <p className="text-xs text-ink-subtle">{description}</p>}
        </div>
      </div>
      <div className="shrink-0">
        {done ? (
          <StatusBadge tone="success">Done</StatusBadge>
        ) : soon || !to ? (
          <StatusBadge tone="neutral">Soon</StatusBadge>
        ) : (
          <Link
            to={to}
            className="font-mono-tech text-xs font-medium text-accent-text hover:underline"
          >
            {actionLabel ?? "Open"}
          </Link>
        )}
      </div>
    </li>
  );
}

/** Keyboard- and hover-accessible tooltip without introducing extra UI packages. */
export function Tooltip({
  content,
  children,
  align = "center",
  className,
}: {
  content: string;
  children: React.ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const alignClass =
    align === "start"
      ? "start-0"
      : align === "end"
        ? "end-0"
        : "left-1/2 -translate-x-1/2";

  return (
    <span
      data-slot="tooltip-wrapper"
      className={cn("relative inline-flex items-center", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      aria-describedby={open ? tooltipId : undefined}
    >
      {children}
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            "vtx-popover pointer-events-none absolute bottom-full z-50 mb-2 w-60 rounded-md px-3 py-2 text-xs leading-relaxed text-ink",
            alignClass
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}

/** Status/error banner alert with optional retry recovery action. */
export function Alert({
  tone = "error",
  onRetry,
  className,
  children,
}: {
  tone?: "error" | "success" | "info" | "warning";
  onRetry?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const styles = {
    error: "border-danger-border bg-danger-soft text-danger-text",
    success: "border-success-border bg-success-soft text-success-text",
    info: "border-info-border bg-info-soft text-info-text",
    warning: "border-warn-border bg-warn-soft text-warn-text",
  };
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;

  return (
    <div
      data-slot="alert"
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-md border px-4 py-3 text-sm",
        styles[tone],
        className
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {onRetry && (
        <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Shimmering skeleton rows for loading states. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div data-slot="skeleton" aria-busy="true" aria-label="Loading content" className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 w-full animate-pulse rounded-md bg-surface-inset" />
      ))}
    </div>
  );
}

/** Standardized empty state container with icon, message, and optional action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-dashed border-edge-strong px-6 text-center",
        compact ? "py-6" : "py-9"
      )}
    >
      <Icon className="mb-3 size-8 text-ink-subtle" aria-hidden="true" />
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-ink-subtle">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Accessible Radix Dialog wrapper. */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim backdrop-blur-xs" />
        <Dialog.Content
          data-slot="modal"
          className="vtx-panel fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg p-6"
        >
          <div className="flex items-start justify-between gap-4 border-b border-edge pb-4">
            <div>
              <Dialog.Title className="text-lg font-semibold leading-snug text-ink">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-sm text-ink-subtle">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Close modal"
                className="flex size-10 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-elevated hover:text-ink cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </Dialog.Close>
          </div>
          <div className="mt-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Confirmation dialog supporting optional mandatory reason validation and audit notice. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = "danger",
  auditNotice,
  requireReason,
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "danger" | "warning" | "primary";
  auditNotice?: string;
  requireReason?: {
    label?: string;
    placeholder?: string;
    minLength?: number;
  };
  busy?: boolean;
  onConfirm: (reason: string) => Promise<void> | void;
}) {
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const minLength = requireReason?.minLength ?? 10;
  const trimmedReason = reason.trim();
  const isReasonValid = !requireReason || trimmedReason.length >= minLength;

  useEffect(() => {
    if (!open) {
      setReason("");
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReasonValid || busy) return;
    void onConfirm(trimmedReason);
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <form data-slot="confirm-dialog" onSubmit={handleSubmit} className="space-y-4">
        {auditNotice && <Alert tone="info">{auditNotice}</Alert>}

        {requireReason && (
          <Textarea
            id={reasonId}
            label={requireReason.label ?? "Reason for action"}
            placeholder={
              requireReason.placeholder ?? `Enter at least ${minLength} characters for the audit trail...`
            }
            hint={
              trimmedReason.length < minLength
                ? `Minimum ${minLength} characters required (${trimmedReason.length}/${minLength}).`
                : `Reason length verified (${trimmedReason.length} characters).`
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant={tone} disabled={busy || !isReasonValid}>
            {busy ? "Processing..." : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
