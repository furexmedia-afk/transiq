import * as React from 'react'
import { cn } from '@/lib/utils'

const Label = React.forwardRef<
  HTMLLabelElement,
  React.ComponentProps<'label'> & { required?: boolean }
>(({ className, required, children, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(
      'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink',
      className,
    )}
    {...props}
  >
    {children}
    {required && (
      <span aria-hidden="true" className="ml-1 text-brand-600">
        *
      </span>
    )}
  </label>
))
Label.displayName = 'Label'

export { Label }
