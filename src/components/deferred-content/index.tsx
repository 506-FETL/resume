import type { ComponentType, ReactNode } from 'react'
import type { MotionProps } from 'motion/react'
import { motion } from 'motion/react'
import { lazy, Suspense, useState } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { preloadComponent } from '@/lib/loading/preload-component'
import { usePreloadedComponent } from '@/hooks/loading/use-preloaded-component'
import { cn } from '@/lib/utils'
import { fadeInUp } from '@/lib/motion'

interface DeferredModule<Props> {
  default: ComponentType<Props>
}

export function createDeferredComponent<Props extends object>(
  loader:
    | (() => Promise<DeferredModule<Props>>)
    | ReturnType<typeof preloadComponent<ComponentType<Props>>>,
  label: string,
  fallback?: ReactNode | ((props: Props) => ReactNode),
  options?: {
    wrapFallback?: boolean
    errorClassName?: string
    revealOnLoad?: boolean
  },
): ComponentType<Props> & {
  preload: () => Promise<DeferredModule<Props>>
} {
  const source =
    typeof loader === 'function' ? preloadComponent(loader) : loader

  const { load } = source

  function placeholder(props: Props) {
    return typeof fallback === 'function' ? (
      fallback(props)
    ) : fallback === undefined ? (
      <ContentSkeleton label={`正在加载${label}`} className='px-0' rows={2} />
    ) : options?.wrapFallback === false ? (
      fallback
    ) : (
      <div className='py-3 text-center'>{fallback}</div>
    )
  }

  function ReadyContent(props: Props) {
    const Resolved = usePreloadedComponent(source)

    return Resolved ? <Resolved {...props} /> : placeholder(props)
  }

  let LazyContent = lazy(load)

  function DeferredComponent(props: Props) {
    const [Content, setContent] = useState(() => source.ready ?? LazyContent)
    const reduced = useReducedMotion()

    const feedbackMotion = {
      variants: fadeInUp,
      initial: reduced ? false : 'hidden',
      animate: reduced
        ? { opacity: 1, y: 0, transition: { duration: 0 } }
        : 'visible',
    } satisfies MotionProps

    return (
      <ErrorBoundary
        onReset={() => {
          LazyContent = lazy(load)
          setContent(() => LazyContent)
        }}
        fallbackRender={({ resetErrorBoundary }) => (
          <motion.div
            {...feedbackMotion}
            className={cn(
              'flex min-h-32 flex-col items-center justify-center gap-3 p-4 text-center text-sm',
              options?.errorClassName,
            )}
          >
            <p role='alert' className='text-muted-foreground'>
              暂时无法加载{label}
            </p>
            <Button variant='outline' size='sm' onClick={resetErrorBoundary}>
              重试
            </Button>
          </motion.div>
        )}
      >
        <Suspense fallback={placeholder(props)}>
          {options?.revealOnLoad ? (
            <ReadyContent {...props} />
          ) : (
            <Content {...props} />
          )}
        </Suspense>
      </ErrorBoundary>
    )
  }

  return Object.assign(DeferredComponent, { preload: load })
}
