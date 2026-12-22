import type { TemplateCardSummary } from '@/modules/template/adapters/source/types'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { adjacentCard } from '../utils'
import { useTemplatePageStore } from '../store'

export function useGalleryNavigation(
  items: TemplateCardSummary[],
  split: boolean,
) {
  const [selection, setSelection] = useState<{
    id: string
    direction: number
  }>()

  const gridRef = useRef<HTMLDivElement>(null)
  const previousItemsRef = useRef(items)
  const reduced = useReducedMotion()

  const position = useCallback(
    (id?: string) =>
      Math.max(
        0,
        items.findIndex((item) => item.templateId === id),
      ),
    [items],
  )

  const index = position(selection?.id)
  const active = items[index]

  const select = useCallback(
    (id: string, repeat = false) => {
      setSelection((last) => ({
        id,
        direction: repeat ? 0 : position(id) < position(last?.id) ? -1 : 1,
      }))
    },
    [position],
  )

  useLayoutEffect(() => {
    if (!split || !active || !gridRef.current) return

    const card = gridRef.current.querySelector<HTMLElement>('[data-current]')

    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, split, index])

  useLayoutEffect(() => {
    const previous = previousItemsRef.current

    previousItemsRef.current = items

    if (reduced || !gridRef.current || !previous.length || previous === items)
      return

    // 有共同模板时由卡片按原位置重排。两组完全不重合时，让新一组一起滑入。
    const ids = new Set(previous.map((item) => item.templateId))

    if (items.some((item) => ids.has(item.templateId))) return

    const move = gridRef.current.animate(
      [{ transform: 'translateY(48px)' }, { transform: 'translateY(0)' }],
      {
        duration: DURATION.slow * 1000,
        easing: `cubic-bezier(${EASE.out.join(',')})`,
      },
    )

    return () => move.cancel()
  }, [items, reduced])

  useEffect(() => {
    if (!split || !active) return

    function move(event: KeyboardEvent) {
      const root = gridRef.current
      const target = event.target

      if (
        !root ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        useTemplatePageStore.getState().previewOpen
      )
        return
      if (
        !(target instanceof HTMLElement) ||
        target.closest(
          '[role="dialog"],[role="listbox"],[role="combobox"],input,textarea,[contenteditable=true]',
        )
      )
        return

      const inside = root.contains(target)
      const layout = root.closest('.template-layout')

      const page =
        target === document.body ||
        target.matches('main') ||
        target.contains(root)

      if (!page && !layout?.contains(target)) return
      if (!inside && !(event.key === 'ArrowLeft' || event.key === 'ArrowRight'))
        return

      const next = adjacentCard(event.key, index, items.length, root)

      if (next === null) return

      event.preventDefault()
      select(items[next].templateId, event.repeat)

      if (inside || page) {
        const buttons = root.querySelectorAll<HTMLButtonElement>(
          '[data-template-preview-trigger]',
        )

        buttons[next]?.focus({ preventScroll: true })
      }
    }

    window.addEventListener('keydown', move)

    return () => window.removeEventListener('keydown', move)
  }, [active, index, items, select, split])

  return {
    grid: gridRef,
    active,
    select,
    direction:
      active?.templateId === selection?.id ? (selection?.direction ?? 1) : 1,
    previous: index > 0 ? () => select(items[index - 1].templateId) : undefined,
    next:
      index < items.length - 1
        ? () => select(items[index + 1].templateId)
        : undefined,
  }
}
