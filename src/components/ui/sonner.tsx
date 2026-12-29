'use client'

import { Spinner } from '@/components/ui/spinner'
import { useOptionalTheme } from '@/components/theme-provider'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
} from 'lucide-react'

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useOptionalTheme()?.theme ?? 'system'
  const reduceMotion = useReducedMotion()

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className='toaster group'
      icons={{
        success: <CircleCheckIcon className='size-4' />,
        info: <InfoIcon className='size-4' />,
        warning: <TriangleAlertIcon className='size-4' />,
        error: <OctagonXIcon className='size-4' />,
        loading: <Spinner className='size-4' />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      toastOptions={{
        style: {
          transitionDuration: reduceMotion
            ? '0s'
            : 'var(--toast-motion-duration, var(--ui-motion-slow))',
          transitionTimingFunction: 'var(--ui-motion-enter-ease)',
        },
        classNames: {
          toast: 'cn-toast',
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
