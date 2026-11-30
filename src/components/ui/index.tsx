import { useEffect, useId, useRef } from 'react'
import type { ReactNode, SelectHTMLAttributes } from 'react'
import { AlertCircle, ChevronDown, Inbox, LoaderCircle, X } from 'lucide-react'

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      <div className="header-actions">{children}</div>
    </header>
  )
}
export function SectionHeader({
  title,
  children,
  icon,
}: {
  title: string
  children?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="section-header">
      <h2>
        {icon}
        {title}
      </h2>
      {children}
    </div>
  )
}
export function Metric({
  label,
  value = '—',
  note,
}: {
  label: string
  value?: ReactNode
  note: string
}) {
  return (
    <div className="metric">
      <p className="metric-label">{label}</p>
      <div className="metric-value">{value}</div>
      <p className="metric-note">{note}</p>
    </div>
  )
}
export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'blue' | 'success' | 'warning' | 'error'
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}
export function Select({
  label,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId()
  return (
    <div className="select-wrap">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <select id={id} {...props}>
        {children}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </div>
  )
}
export function EmptyState({
  title,
  children,
  action,
  small = false,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
  small?: boolean
}) {
  return (
    <div className={`empty-state ${small ? 'empty-small' : ''}`}>
      <Inbox size={25} strokeWidth={1.4} aria-hidden="true" />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
export function LoadingState({ label = 'Loading parking data…' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle className="spin" size={18} aria-hidden="true" />
      {label}
    </div>
  )
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <AlertCircle size={19} aria-hidden="true" />
      <div>
        <h3>Data could not be loaded</h3>
        <p>{message}</p>
        {onRetry && (
          <button className="text-link" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  )
}
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="filter-bar">{children}</div>
}
export function Tabs<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  label: string
}) {
  return (
    <nav className="tabs" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          aria-pressed={value === option}
          className={value === option ? 'active' : ''}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </nav>
  )
}
export function DetailDrawer({
  title,
  children,
  onClose,
  subtitle,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  subtitle?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => {
    const element = dialog.current!
    const trigger = document.activeElement
    element.showModal()
    return () => {
      element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      className="detail-drawer"
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="drawer-inner">
        <header className="drawer-header">
          <div>
            {subtitle && <p className="eyebrow">{subtitle}</p>}
            <h2 id={heading}>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close details">
            <X size={21} />
          </button>
        </header>
        <div className="drawer-content">{children}</div>
      </div>
    </dialog>
  )
}
export function ConfirmationDialog({
  title,
  children,
  onConfirm,
  onClose,
}: {
  title: string
  children: ReactNode
  onConfirm: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const element = ref.current!
    const trigger = document.activeElement
    element.showModal()
    return () => {
      element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="confirmation-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={id}>{title}</h2>
      <p>{children}</p>
      <div className="dialog-actions">
        <button className="button" onClick={onClose}>
          Cancel
        </button>
        <button className="button button-primary" onClick={onConfirm}>
          Reset preferences
        </button>
      </div>
    </dialog>
  )
}
export function DataTable({
  headings,
  children,
  caption,
}: {
  headings: ReactNode[]
  children: ReactNode
  caption: string
}) {
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {headings.map((heading, index) => (
              <th key={index} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
export function JsonFacts({ value }: { value: unknown }) {
  return <pre>{JSON.stringify(value, null, 2)}</pre>
}
export function Pager({
  offset,
  total,
  onChange,
  limit = 25,
  busy = false,
}: {
  offset: number
  total: number
  onChange: (offset: number) => void
  limit?: number
  busy?: boolean
}) {
  return (
    <footer className="pagination">
      <span>
        {total ? `${offset + 1}–${Math.min(offset + limit, total)} of ${total}` : 'No records'}
      </span>
      <div>
        <button
          className="button"
          aria-label="Previous page"
          disabled={offset === 0 || busy}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          Previous
        </button>
        <button
          className="button"
          aria-label="Next page"
          disabled={offset + limit >= total || offset + limit > 10000 || busy}
          onClick={() => onChange(offset + limit)}
        >
          Next
        </button>
      </div>
    </footer>
  )
}
