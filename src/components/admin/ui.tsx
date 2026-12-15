import { type ReactNode, type SelectHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/** White rounded card used across the staff portal. */
export function AdminCard({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-[12px] border border-ink/[0.07] bg-white shadow-[0_14px_40px_-28px_rgba(16,16,16,0.45)]',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Labeled field wrapper — small caps gray label above the control. */
export function Field({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body"
      >
        {label}
      </label>
      {children}
    </div>
  )
}

const inputBase =
  'h-11 w-full rounded-xl border border-ink/[0.08] bg-surface px-3 text-[13px] font-medium text-ink outline-none transition placeholder:text-muted focus:border-ink/25 focus:bg-white focus:ring-2 focus:ring-ink/50 disabled:cursor-not-allowed disabled:opacity-60 read-only:cursor-text read-only:select-text read-only:focus:bg-surface read-only:focus:ring-0'

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputBase, className)} />
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'w-full rounded-xl border border-ink/[0.08] bg-surface px-3 py-2.5 text-[13px] font-medium leading-5 text-ink outline-none transition placeholder:text-muted focus:border-ink/25 focus:bg-white focus:ring-2 focus:ring-ink/50 read-only:cursor-text read-only:select-text read-only:focus:bg-surface read-only:focus:ring-0',
        className,
      )}
    />
  )
}

export function SelectInput({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={cn(inputBase, 'appearance-none pr-9', className)}>
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-body"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  )
}

/** Section divider: icon + uppercase label + trailing rule line. */
export function SectionHeader({ icon: Icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="mb-4 mt-7 flex items-center gap-2 first:mt-0">
      <span className="text-ink">{Icon}</span>
      <h3 className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-ink">
        {title}
      </h3>
      <span aria-hidden="true" className="h-px flex-1 bg-ink/[0.08]" />
    </div>
  )
}

/** Page title with trailing short rule, e.g. "All Loads —". */
export function PageTitle({ icon: Icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="mb-5 flex items-center gap-2.5">
      <span className="text-ink">{Icon}</span>
      <h1 className="text-xl font-extrabold tracking-tight text-ink">{title}</h1>
      <span
        aria-hidden="true"
        className="h-[3px] w-12 rounded-full bg-ink"
      />
    </div>
  )
}

export type PillTone = 'gray' | 'green' | 'amber' | 'blue' | 'red'

const PILL_TONES: Record<PillTone, string> = {
  gray: 'border-ink/10 bg-ink/[0.04] text-body',
  green: 'border-success-line bg-success-soft text-success-ink',
  amber: 'border-warning-line bg-warning-soft text-warning-ink',
  blue: 'border-line bg-surface-pale text-ink',
  red: 'border-danger-line bg-danger-soft text-danger-ink',
}
const PILL_DOTS: Record<PillTone, string> = {
  gray: 'bg-line',
  green: 'bg-success',
  amber: 'bg-warning',
  blue: 'bg-line-strong',
  red: 'bg-danger',
}

/** BOOKED-style status pill. */
export function Pill({ children, tone = 'gray' }: { children: ReactNode; tone?: PillTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.14em]',
        PILL_TONES[tone],
      )}
    >
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', PILL_DOTS[tone])} />
      {children}
    </span>
  )
}

/** Status → pill tone for load status values. */
export const loadStatusTone = (status: string): PillTone =>
  status === 'delivered' ? 'green' : status === 'in_transit' ? 'blue' : 'amber'

/** Shared class names for the two header button styles (outline vs black). */
export const headerButtonBase =
  'inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-[11px] font-bold text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/60 sm:px-4'

export const headerButtonOutline =
  'border border-ink/[0.12] bg-white shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:border-ink/25 hover:text-ink'

// Restyled to the public brand palette (colour/radius only — no layout change).
export const headerButtonBlack =
  'border border-body bg-body text-white shadow-[0_10px_24px_-10px_rgba(180,18,17,0.6)] hover:bg-ink focus-visible:ring-offset-2'
