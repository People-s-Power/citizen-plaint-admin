/**
 * Small building blocks shared by the People Power request screens.
 * Styled with the console's admin-kit language (slate canvas, white panels).
 */
import React, { useEffect } from "react"
import { cn } from "@/lib/utils"
import { Button, Spinner } from "@/components/ui/admin-kit"

export function PpModal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean
  title: React.ReactNode
  description?: React.ReactNode
  onClose: () => void
  children?: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 md:p-8"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={cn(
          "mt-10 w-full rounded-xl border border-slate-200 bg-white shadow-xl",
          wide ? "max-w-2xl" : "max-w-md",
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children && <div className="px-5 py-4">{children}</div>}
        {footer && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/** Confirm dialog with an optional (or required) free-text field. */
export function PpConfirm({
  open,
  title,
  description,
  confirmLabel,
  tone = "primary",
  field,
  busy,
  onClose,
  onConfirm,
  children,
}: {
  open: boolean
  title: string
  description?: React.ReactNode
  confirmLabel: string
  tone?: "primary" | "danger"
  field?: { label: string; placeholder?: string; required?: boolean; initial?: string }
  busy?: boolean
  onClose: () => void
  onConfirm: (text: string) => void
  children?: React.ReactNode
}) {
  const [text, setText] = React.useState(field?.initial || "")
  useEffect(() => {
    if (open) setText(field?.initial || "")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const blocked = Boolean(field?.required && !text.trim())
  return (
    <PpModal
      open={open}
      title={title}
      description={description}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={() => onConfirm(text.trim())}
            disabled={blocked}
            loading={busy}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {field && (
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600">
            {field.label}
            {field.required && <span className="text-rose-600"> *</span>}
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder={field.placeholder}
            className={ppInput}
          />
        </label>
      )}
    </PpModal>
  )
}

export const ppInput = cn(
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900",
  "placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-200",
  "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500",
)

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  )
}

/** Card with a heading, used for every block on the detail page. */
export function Section({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className={cn("px-4 py-4", bodyClassName)}>{children}</div>
    </section>
  )
}

export function KeyValue({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-800">{children}</dd>
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="px-6 py-14 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-500">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 8v5M12 16h.01" strokeLinecap="round" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      </div>
      <p className="text-sm font-semibold text-slate-900">Couldn&apos;t load this</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{message}</p>
      {onRetry && (
        <div className="mt-4 flex justify-center">
          <Button onClick={onRetry}>Try again</Button>
        </div>
      )}
    </div>
  )
}

export function InlineLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 px-4 py-10 text-sm text-slate-500" aria-busy="true">
      <Spinner /> {label}
    </div>
  )
}
