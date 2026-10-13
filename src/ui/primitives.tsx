import { AlertTriangle, Check, ChevronLeft, ChevronRight, Info, type LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { IconButton } from './Button'

// ---------- estructura ----------

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  /** muestra "atrás": vuelve en la historia o, si se entró directo, a esta ruta */
  back?: string
}) {
  const navigate = useNavigate()
  return (
    <header className={`page-header${back ? ' page-header--sub' : ''}`}>
      {back && (
        <IconButton
          icon={ChevronLeft}
          label="Atrás"
          className="page-header__back"
          size={26}
          onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(back))}
        />
      )}
      <div className="page-header__text">
        <h1 className="page-header__title">{title}</h1>
        {subtitle && <div className="page-header__subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="row row--sm">{actions}</div>}
      {/* tercera celda vacía: el título queda centrado entre "atrás" y nada */}
      {back && !actions && <span aria-hidden />}
    </header>
  )
}

export function Section({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      {(title || action) && (
        <div className="section__head">
          <h2 className="section__title">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Card({
  children,
  flush,
  hero,
  muted,
  className,
}: {
  children: ReactNode
  flush?: boolean
  hero?: boolean
  muted?: boolean
  className?: string
}) {
  const cls = ['card', flush && 'card--flush', hero && 'card--hero', muted && 'card--muted', className]
  return <div className={cls.filter(Boolean).join(' ')}>{children}</div>
}

// ---------- listas ----------

type ListRowProps = {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  to?: string
  chevron?: boolean
  me?: boolean
  avatar?: boolean
}

export function ListRow({ leading, title, subtitle, trailing, onClick, to, chevron, me, avatar }: ListRowProps) {
  const cls = [
    'list-row',
    (onClick || to) && 'list-row--tap',
    me && 'list-row--me',
    avatar && 'list-row--avatar',
  ]
    .filter(Boolean)
    .join(' ')
  const content = (
    <>
      {leading}
      <span className="list-row__main">
        <span className="list-row__title">
          {title}
          {me && <span className="sr-only"> (vos)</span>}
        </span>
        {subtitle && <span className="list-row__subtitle">{subtitle}</span>}
      </span>
      {(trailing || chevron) && (
        <span className="list-row__trailing">
          {trailing}
          {chevron && <ChevronRight size={18} strokeWidth={1.75} className="list-row__chevron" aria-hidden />}
        </span>
      )}
    </>
  )
  if (to)
    return (
      <Link to={to} className={cls}>
        {content}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" className={cls} onClick={onClick}>
        {content}
      </button>
    )
  return <div className={cls}>{content}</div>
}

// ---------- etiquetas ----------

export type Tone = 'neutral' | 'accent' | 'positive' | 'negative' | 'warning' | 'info'

export function Pill({
  tone = 'neutral',
  icon: Icon,
  large,
  children,
}: {
  tone?: Tone
  icon?: LucideIcon
  large?: boolean
  children: ReactNode
}) {
  return (
    <span className={`pill${tone !== 'neutral' ? ` pill--${tone}` : ''}${large ? ' pill--lg' : ''}`}>
      {Icon && <Icon size={large ? 14 : 12} strokeWidth={2.2} aria-hidden />}
      {children}
    </span>
  )
}

/** estado de algo: punto de color + texto ("Falta resultado", "Completo") */
export function Status({
  tone = 'neutral',
  large,
  children,
}: {
  tone?: Tone
  large?: boolean
  children: ReactNode
}) {
  return (
    <span className={`status${tone !== 'neutral' ? ` status--${tone}` : ''}${large ? ' status--lg' : ''}`}>{children}</span>
  )
}

export function Chip({
  selected,
  onClick,
  children,
  leading,
  disabled,
}: {
  selected?: boolean
  onClick?: () => void
  children: ReactNode
  leading?: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`chip${leading ? ' chip--avatar' : ''}`}
      aria-pressed={selected ?? false}
      onClick={onClick}
      disabled={disabled}
    >
      {leading}
      {children}
    </button>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact,
  label,
}: {
  options: { value: T; label: ReactNode }[]
  value: T
  onChange: (v: T) => void
  compact?: boolean
  label?: string
}) {
  return (
    <div className={`seg${compact ? ' seg--compact' : ''}`} role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          className="seg__opt"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------- acciones en un sheet ----------

/** agrupa Option como lista de iOS: un solo bloque, separadores finos */
export function Options({ children }: { children: ReactNode }) {
  return <div className="options">{children}</div>
}

export function Option({
  icon: Icon,
  title,
  subtitle,
  onClick,
  danger,
  selected,
  disabled,
}: {
  icon?: LucideIcon
  title: ReactNode
  subtitle?: ReactNode
  onClick: () => void
  danger?: boolean
  selected?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`option${danger ? ' option--danger' : ''}`}
      onClick={onClick}
      aria-pressed={selected}
      disabled={disabled}
    >
      {Icon && (
        <span className="option__icon">
          <Icon size={20} strokeWidth={1.75} aria-hidden />
        </span>
      )}
      <span className="option__main">
        <span className="option__title">{title}</span>
        {subtitle && <span className="option__subtitle">{subtitle}</span>}
      </span>
      {selected === true && <Check size={18} strokeWidth={2} className="option__check" aria-hidden />}
    </button>
  )
}

// ---------- formularios ----------

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
    </label>
  )
}

export function Switch({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <label className="switch">
      <span className="grow" id={id}>
        {children}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-labelledby={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

/** pesos enteros con separador de miles es-AR ("180.000"), teclado numérico */
export function MoneyInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  ariaLabel,
}: {
  value: number | null
  onChange: (v: number | null) => void
  placeholder?: string
  autoFocus?: boolean
  ariaLabel?: string
}) {
  return (
    <div className="input-money">
      <span aria-hidden>$</span>
      <input
        className="input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        placeholder={placeholder ?? '0'}
        autoFocus={autoFocus}
        value={value == null ? '' : value.toLocaleString('es-AR')}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
          onChange(digits === '' ? null : Number(digits))
        }}
      />
    </div>
  )
}

// ---------- datos ----------

export function Stat({ value, label, tone }: { value: ReactNode; label: ReactNode; tone?: 'positive' | 'negative' }) {
  return (
    <div className="stat">
      <span className={`stat__value${tone ? ` t-${tone}` : ''}`}>{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  )
}

export function ProbabilityBar({ pA }: { pA: number }) {
  const a = Math.round(pA * 100)
  return (
    <div className="prob" role="img" aria-label={`${a}% contra ${100 - a}%`}>
      <div style={{ width: `${a}%` }} />
      <div style={{ width: `${100 - a}%` }} />
    </div>
  )
}

/** fecha como "hoja de calendario": 22 / OCT (en vez de un ícono en las listas) */
export function DateTile({ date, muted }: { date: string; muted?: boolean }) {
  const [, m, d] = date.split('-').map(Number)
  const MON = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
  return (
    <span className={`date-tile${muted ? ' date-tile--muted' : ''}`} aria-hidden>
      <span className="date-tile__day">{d}</span>
      <span className="date-tile__mon">{MON[m - 1]}</span>
    </span>
  )
}

// ---------- estados ----------

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  /** solo para estados de error/conexión; un vacío común va sin ícono */
  icon?: LucideIcon
  title: ReactNode
  body?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      {Icon && (
        <span className="empty__icon">
          <Icon size={32} strokeWidth={1.4} aria-hidden />
        </span>
      )}
      <div className="empty__title">{title}</div>
      {body && <div className="t-subhead">{body}</div>}
      {action}
    </div>
  )
}

export function Skeleton({ height = 16, width = '100%', radius }: { height?: number; width?: number | string; radius?: number }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius }} aria-hidden />
}

export function Notice({ children, info }: { children: ReactNode; info?: boolean }) {
  const Icon = info ? Info : AlertTriangle
  return (
    <div className={`notice${info ? ' notice--info' : ''}`} role="note">
      <Icon size={18} strokeWidth={1.9} aria-hidden />
      <div className="grow">{children}</div>
    </div>
  )
}
