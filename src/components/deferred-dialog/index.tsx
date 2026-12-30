import { preloadComponent } from '@/lib/loading/preload-component'
import { backgroundFailure } from '@/lib/diagnostics'
import type { ComponentType, ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { loadComponent } from '@/lib/loading/load-component'
import { useDialogOpener } from '@/hooks/a11y/use-dialog-opener'
import { OpeningFeedback } from './opening-feedback'

interface DeferredDialogProps<Props> {
  loadingTitle?: string
  open: boolean
  onClose: () => void
  children: (
    Content: ComponentType<Props>,
    opener: HTMLElement | null,
  ) => ReactNode
}

type DeferredPanel<Props> = ComponentType<DeferredDialogProps<Props>> & {
  preload: () => void
}

export function deferDialog<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  title: string,
): DeferredPanel<Props>

export function deferDialog<Props extends object, Key extends string>(
  load: () => Promise<Record<Key, ComponentType<Props>>>,
  title: string,
  name: Key,
): DeferredPanel<Props>

export function deferDialog<Props extends object, Key extends string>(
  load: () => Promise<Record<Key, ComponentType<Props>>>,
  title: string,
  name: Key = 'default' as Key,
) {
  const source = preloadComponent(loadComponent(load, name))

  function DeferredDialog({
    open,
    onClose,
    children,
    loadingTitle = title,
  }: DeferredDialogProps<Props>) {
    const [Content, setContent] = useState<ComponentType<Props> | null>(null)
    const [failed, setFailed] = useState(false)
    const opener = useDialogOpener(open)

    const ready = source.ready

    if (open && !Content && ready) setContent(() => ready)

    useEffect(() => {
      if (!open || Content) return

      let active = true

      setFailed(false)

      source.load().then(
        ({ default: Component }) => {
          if (active) setContent(() => Component)
        },
        () => {
          if (active) setFailed(true)
        },
      )

      return () => {
        active = false
      }
    }, [open, Content])

    function feedback(failed: boolean) {
      return (
        open && (
          <OpeningFeedback
            title={loadingTitle}
            opener={opener}
            onClose={onClose}
            failed={failed}
          />
        )
      )
    }

    if (!Content) return feedback(failed)

    return (
      <ErrorBoundary fallback={feedback(true)}>
        {children(Content, opener)}
      </ErrorBoundary>
    )
  }

  return Object.assign(DeferredDialog, {
    preload: () => {
      source.load().catch(backgroundFailure.script)
    },
  })
}
