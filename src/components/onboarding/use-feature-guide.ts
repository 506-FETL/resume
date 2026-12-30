import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
} from 'react'
import useUserStore from '@/modules/identity/store'
import { useFeatureGuidesStore } from '@/store/feature-guides'
import { findGuideTarget, useGuideAnchor } from './use-guide-anchor'
import type { FeatureGuideOptions, GuideController } from './types'

export function useFeatureGuide(options: FeatureGuideOptions): GuideController {
  const { id, enabled, contextKey, steps } = options
  const sessionId = useId()
  const account = useUserStore((state) => state.currentUser?.id ?? 'guest')
  const authKnown = useUserStore((state) => state.authStatus !== 'unknown')

  const dismissed = useFeatureGuidesStore((state) =>
    state.dismissed[account]?.includes(id),
  )

  const current = useFeatureGuidesStore((state) => state.active)
  const occupied = !!current && current.session !== sessionId
  const eligible = enabled && authKnown && !occupied && !dismissed
  const active = eligible && current?.session === sessionId
  const index = active ? current.step : 0
  const anchor = useGuideAnchor(steps[index].target, eligible, id, index)
  const [presentedIndex, setPresentedIndex] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [focusStep, setFocusStep] = useState(false)
  const entryRef = useRef<HTMLElement | null>(null)
  const optionsRef = useRef(options)

  optionsRef.current = options

  // 下一步可能先打开抽屉或挂载选区。保留上一步卡片，等新目标出现后再移动。
  const previousAnchorRef = useRef<{
    target: HTMLElement
    index: number
  } | null>(null)

  const previousAnchor = previousAnchorRef.current

  const waiting =
    active &&
    !anchor.target &&
    !!previousAnchor &&
    previousAnchor.index !== index

  const target = waiting ? previousAnchor.target : anchor.target
  const targetIndex = waiting ? previousAnchor.index : index

  const suspended =
    !enabled || occupied || anchor.blocked || (active && !target)

  useLayoutEffect(() => {
    if (!anchor.target) return
    if (index === 0) entryRef.current = anchor.target

    previousAnchorRef.current = { target: anchor.target, index }

    if (!active) useFeatureGuidesStore.getState().move(id, sessionId, 0)
  }, [active, anchor.target, id, index, sessionId])

  useLayoutEffect(() => {
    if (!suspended) return

    setPresentedIndex(null)
    setFocusStep(false)
  }, [suspended])

  const stop = useCallback(
    (reason: 'dismiss' | 'context') => {
      const store = useFeatureGuidesStore.getState()

      if (store.active?.session !== sessionId) return

      previousAnchorRef.current = null
      setPresentedIndex(null)
      setBusy(false)
      setFocusStep(false)
      store.release()
      optionsRef.current.onStop?.(reason)
    },
    [sessionId],
  )

  const interrupt = useCallback(() => stop('context'), [stop])
  const ready = useCallback(() => setBusy(false), [])

  useLayoutEffect(
    () => interrupt,
    [account, contextKey, eligible, id, interrupt],
  )

  useEffect(() => {
    if (!waiting) return

    const timer = setTimeout(interrupt, 6000)

    return () => clearTimeout(timer)
  }, [waiting, interrupt])

  const close = useCallback(() => {
    if (isGuideUi(document.activeElement)) {
      const trigger = entryRef.current?.isConnected
        ? entryRef.current
        : findGuideTarget(optionsRef.current.steps[0].target)

      trigger?.focus({ preventScroll: true })
    }

    useFeatureGuidesStore.getState().dismiss(account, id)
    stop('dismiss')
  }, [account, id, stop])

  const changeStep = useCallback(
    (direction: 1 | -1) => {
      const store = useFeatureGuidesStore.getState()

      if (store.active?.session !== sessionId) return

      const currentIndex = store.active.step
      const nextIndex = currentIndex + direction
      const { steps, prepare } = optionsRef.current

      if (nextIndex < 0) return
      if (
        direction === 1 &&
        (nextIndex >= steps.length || steps[currentIndex].terminal)
      ) {
        close()

        return
      }

      if (isGuideUi(document.activeElement)) {
        setFocusStep(true)

        document
          .querySelector<HTMLElement>('[data-feature-guide-next]')
          ?.focus({ preventScroll: true })
      }

      if (prepare?.(nextIndex) === false) {
        interrupt()

        return
      }

      setBusy(!!steps[nextIndex].animated)
      setPresentedIndex(null)
      store.move(id, sessionId, nextIndex)
    },
    [close, id, interrupt, sessionId],
  )

  const next = useCallback(() => changeStep(1), [changeStep])
  const previous = useCallback(() => changeStep(-1), [changeStep])

  return {
    active,
    target,
    blocked: anchor.blocked,
    suspended,
    interrupt,
    index,
    targetIndex,
    presentedIndex,
    busy: busy || waiting,
    focusStep,
    step: steps[targetIndex],
    count: steps.length,
    next,
    previous,
    presented: setPresentedIndex,
    close,
    ready,
  }
}

function isGuideUi(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(target.closest('[data-feature-guide-ui]'))
  )
}
