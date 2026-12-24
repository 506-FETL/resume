import * as React from 'react'
import '@/components/rich-text/ui-primitive/badge/badge-colors.scss'
import '@/components/rich-text/ui-primitive/badge/badge-group.scss'
import '@/components/rich-text/ui-primitive/badge/badge.scss'

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'ghost' | 'white' | 'gray' | 'green' | 'default'
  size?: 'default' | 'small'
  appearance?: 'default' | 'subdued' | 'emphasized'
  trimText?: boolean
}

export function Badge({
  ref,
  variant,
  size = 'default',
  appearance = 'default',
  trimText = false,
  className,
  children,
  ...props
}: BadgeProps & { ref?: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={ref}
      className={`tiptap-badge ${className || ''}`}
      data-style={variant}
      data-size={size}
      data-appearance={appearance}
      data-text-trim={trimText ? 'on' : 'off'}
      {...props}
    >
      {children}
    </div>
  )
}

Badge.displayName = 'Badge'

export default Badge
