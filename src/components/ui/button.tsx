import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/**
 * Admin/staff wrapper around THE button (components/site/Button.tsx).
 *
 * There is one button look in this project: the `lg-btn` split button with its
 * three variants (primary red / light secondary / dark secondary). This wrapper
 * maps the historic shadcn variant names onto those three so the staff admin
 * cannot drift into a fourth button style.
 */
const buttonVariants = cva(['lg-btn'], {
  variants: {
    variant: {
      default: 'lg-btn--dark',
      primary: 'lg-btn--red',
      brand: 'lg-btn--red',
      destructive: 'lg-btn--red',
      outline: 'lg-btn--light',
      'outline-light': 'lg-btn--dark',
      ghost: 'lg-btn--light',
      'ghost-light': 'lg-btn--dark',
      link: 'lg-btn--light',
    },
    size: {
      default: '',
      sm: 'lg-btn--sm',
      lg: 'lg-btn--sm',
      icon: 'lg-btn--sm',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
  },
})

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render as the child element (e.g. a router <Link>) with button styles. */
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', children, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return (
      <Comp
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      >
        {/* visible label is mandatory — a button must never be blank or icon-only */}
        {children}
      </Comp>
    )
  },
)
Button.displayName = 'Button'

export { Button, buttonVariants }
