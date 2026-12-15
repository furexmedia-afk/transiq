import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * THE button. One component, three variants — nothing else in the app may
 * style a button of its own:
 *
 *   primary        brand red fill, white label, white arrow tile, darker red hover
 *   secondary      light: white fill, charcoal label, line border, pale hover
 *   secondaryDark  dark: transparent, white label, 1px white border, white-10 hover
 *   inverse        for a RED or dark surface: white fill, red bold label, red icon
 *                  tile with a white glyph (never white-on-red / empty icon)
 *
 * Every button carries a visible text label and an arrow tile, so a button can
 * never render as an empty white box or as white-on-white / dark-on-dark.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'secondaryDark' | 'inverse'
export type ButtonSize = 'md' | 'sm'

type LegacyButtonVariant = 'red' | 'light' | 'dark' | 'ghost' | 'ghost-light' | 'outline' | 'white'

type CommonProps = {
  children: ReactNode
  /** `primary` | `secondary` | `secondaryDark` — legacy names still accepted. */
  variant?: ButtonVariant | LegacyButtonVariant
  size?: ButtonSize
  className?: string
  block?: boolean
  /** Icon shown inside the arrow tile (defaults to ↗). */
  icon?: ReactNode
  /** Hide the arrow tile — only for compact inline actions with their own icon. */
  hideIcon?: boolean
  'aria-label'?: string
  /** Pass-through for legacy call sites that toggle visibility. */
  id?: string
  /** Opens an external link in a new tab (href buttons only). */
  newTab?: boolean
  style?: CSSProperties
}

type AsLink = CommonProps & { to: string; href?: never; onClick?: () => void; type?: never; disabled?: never }
type AsAnchor = CommonProps & { href: string; to?: never; onClick?: () => void; type?: never; disabled?: never }
type AsButton = CommonProps & {
  to?: never
  href?: never
  onClick?: () => void
  type?: 'button' | 'submit'
  disabled?: boolean
}

export type ButtonProps = AsLink | AsAnchor | AsButton

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'lg-btn--red',
  secondary: 'lg-btn--light',
  secondaryDark: 'lg-btn--dark',
  inverse: 'lg-btn--inverse',
}

/** Legacy variant names kept working so older call sites keep rendering. */
const ALIASES: Record<string, ButtonVariant> = {
  red: 'primary',
  light: 'secondary',
  dark: 'secondaryDark',
  ghost: 'secondary',
  'ghost-light': 'secondaryDark',
  outline: 'secondary',
  white: 'secondary',
}

export function Button(props: ButtonProps) {
  const {
    children,
    variant = 'primary',
    size = 'md',
    className,
    block,
    icon,
    hideIcon,
    id,
    style,
    newTab,
    ...rest
  } = props as CommonProps & Record<string, unknown>

  const resolved = ALIASES[variant as string] ?? (variant as ButtonVariant)

  const cls = cn(
    'lg-btn',
    VARIANT_CLASS[resolved] ?? VARIANT_CLASS.primary,
    size === 'sm' && 'lg-btn--sm',
    block && 'lg-btn--block',
    (rest.disabled as boolean) && 'pointer-events-none opacity-60',
    className,
  )

  const inner = (
    <>
      {!hideIcon && (
        <span className="lg-btn__icon" aria-hidden="true">
          {icon ?? <ArrowUpRight size={size === 'sm' ? 14 : 16} strokeWidth={2.4} />}
        </span>
      )}
      <span className="lg-btn__label">{children}</span>
    </>
  )

  const ariaLabel = rest['aria-label'] as string | undefined

  if (rest.to) {
    return (
      <Link to={rest.to as string} className={cls} aria-label={ariaLabel} id={id} style={style} onClick={rest.onClick as (() => void) | undefined}>
        {inner}
      </Link>
    )
  }
  if (rest.href) {
    return (
      <a
        href={rest.href as string}
        className={cls}
        aria-label={ariaLabel}
        id={id}
        style={style}
        onClick={rest.onClick as (() => void) | undefined}
        {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {inner}
      </a>
    )
  }
  return (
    <button
      type={(rest.type as 'button' | 'submit') ?? 'button'}
      onClick={rest.onClick as (() => void) | undefined}
      disabled={rest.disabled as boolean | undefined}
      className={cls}
      aria-label={ariaLabel}
      id={id}
      style={style}
    >
      {inner}
    </button>
  )
}

export default Button
