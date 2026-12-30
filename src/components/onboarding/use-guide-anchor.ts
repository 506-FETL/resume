import { useLayoutEffect, useState } from 'react'
import type { FeatureGuideId } from '@/store/feature-guides'

const surfaces = [
  '[data-slot="dialog-content"]',
  '[data-slot="alert-dialog-content"]',
  '[data-slot="drawer-popup"]',
  '[data-slot="dropdown-menu-content"]',
  '[data-slot="select-content"]',
  '[data-slot="combobox-content"]',
  '[data-slot="popover-content"]:not([data-feature-guide-ui])',
  'dialog[open]',
].join(',')

const unavailable =
  '[inert], [hidden], [aria-hidden="true"], [data-slot="drawer-popup"][data-state="closed"]'

function isAvailable(node: HTMLElement) {
  return (
    node.isConnected &&
    !node.closest(unavailable) &&
    !node.matches(':disabled, [aria-disabled="true"]') &&
    (node.checkVisibility
      ? node.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      : getComputedStyle(node).visibility === 'visible')
  )
}

// 画布开合改变页头宽度，入口自身尺寸不变。
export function guidePositionContext(target: HTMLElement) {
  return target.closest('[data-assistant-chat] > header') ?? target
}

export function findGuideTarget(selector: string, root: ParentNode = document) {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).find(
    (node) => {
      if (!isAvailable(node)) return false

      const rect = node.getBoundingClientRect()

      return (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < innerHeight &&
        rect.left < innerWidth
      )
    },
  )
}

export function useGuideAnchor(
  selector: string,
  enabled: boolean,
  id: FeatureGuideId,
  index: number,
) {
  const [state, setState] = useState<{
    selector: string
    target: HTMLElement | null
    blocked: boolean
  }>({ selector, target: null, blocked: false })

  useLayoutEffect(() => {
    if (!enabled) return

    let candidates: HTMLElement[] = []
    let layers: HTMLElement[] = []
    const visible = new Set<Element>()

    const structuralAttributes = [
      'data-state',
      'data-feature-guide-selection',
      'open',
      'hidden',
    ]

    const publish = () => {
      const allowed = (node: HTMLElement) =>
        layers.every((layer) => layer.contains(node))

      const blocked = layers.length > 0 && !candidates.some(allowed)

      const target =
        candidates.find(
          (node) => visible.has(node) && allowed(node) && isAvailable(node),
        ) ?? null

      setState((previous) =>
        previous.selector === selector &&
        previous.target === target &&
        previous.blocked === blocked
          ? previous
          : { selector, target, blocked },
      )
    }

    // 视口及滚动容器共同决定目标可见范围。
    const intersection = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.intersectionRatio >= 0.01) visible.add(entry.target)
          else visible.delete(entry.target)
        }

        publish()
      },
      { threshold: 0.01 },
    )

    const scan = () => {
      const next = Array.from(document.querySelectorAll<HTMLElement>(selector))

      for (const node of candidates) {
        if (next.includes(node)) continue

        intersection.unobserve(node)
        visible.delete(node)
      }

      layers = Array.from(
        document.querySelectorAll<HTMLElement>(surfaces),
      ).filter((layer) => {
        if (layer.closest('[hidden]') || !layer.getClientRects().length)
          return false
        if (layer.matches('[data-feature-guide-demo="comment"]')) return false

        // 手机的划词和引用控件位于演示画布之外的 Portal。
        return !(
          id === 'assistant-quote' &&
          index > 0 &&
          layer.matches('[data-assistant-canvas]')
        )
      })

      observer.disconnect()

      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributeFilter: structuralAttributes,
      })

      // 仅目标和祖先的样式、禁用状态变化需要检查，跳过页面其余动效。
      for (const node of next) {
        if (!candidates.includes(node)) intersection.observe(node)

        for (
          let parent: HTMLElement | null = node;
          parent && parent !== document.body;
          parent = parent.parentElement
        ) {
          observer.observe(parent, {
            attributeFilter: [
              'style',
              'class',
              'inert',
              'disabled',
              'aria-hidden',
              'aria-disabled',
            ],
          })
        }
      }

      candidates = next
      publish()
    }

    const relevant = [selector, surfaces].join(',')

    const affectsTargets = (node: Node) =>
      node instanceof Element &&
      (node.matches(relevant) || !!node.querySelector(relevant))

    const observer = new MutationObserver((records) => {
      let changed = false

      for (const record of records) {
        if (record.type === 'childList') {
          if (
            [...record.addedNodes, ...record.removedNodes].some(affectsTargets)
          )
            return scan()

          continue
        }

        const node = record.target as HTMLElement

        if (!structuralAttributes.includes(record.attributeName!))
          changed = true
        else if (
          node.matches(relevant) ||
          candidates.includes(node) ||
          layers.includes(node) ||
          (record.attributeName === 'hidden' && node.querySelector(relevant))
        )
          return scan()
      }

      if (changed) publish()
    })

    scan()

    return () => {
      observer.disconnect()
      intersection.disconnect()
    }
  }, [enabled, id, index, selector])

  return {
    target: enabled && state.selector === selector ? state.target : null,
    blocked: enabled && state.selector === selector && state.blocked,
  }
}
