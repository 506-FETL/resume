import { useEffect, useEffectEvent, useState, type RefObject } from 'react'
import { collectCheckFields } from '@/modules/optimization/application/content-check'
import useResumeStore from '@/modules/resume/store/form'
import useResumeConfigStore from '@/modules/resume/store/config'
import { getFormPayload } from '@/modules/resume/domain/snapshot'
import { usePreparationUiStore } from '../../preparation-store'
import { fieldKey } from '../../utils/check-geometry'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useScrollToSection } from './use-scroll-to-section'
import './paper-editing.css'

export function usePaperEditing(
  ref: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  editing: boolean,
) {
  const section = useResumeStore((state) => state.activeTabId)
  const id = usePreparationUiStore((state) => state.entries[section])
  const mobile = useIsMobile()
  const reduce = useReducedMotion()
  const scrollTo = useScrollToSection(ref)
  const [profileKey, setProfileKey] = useState<string>()

  useEffect(() => {
    const root = ref.current

    if (!root || !enabled) return

    root.dataset.editPaper = reduce ? 'reduced' : 'active'

    const click = (event: MouseEvent) => {
      const el = event.target

      if (
        !(el instanceof Element) ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.shiftKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        el.closest(
          'a,button,input,[role=button],[contenteditable=true],[data-resume-hidden-page],[data-resume-measurement-source],[inert]',
        ) ||
        !el.closest('[data-resume-page]') ||
        window.getSelection()?.isCollapsed === false
      )
        return

      const key = el.closest<HTMLElement>('[data-comment-node-key]')?.dataset
        .commentNodeKey

      const group =
        key?.split('/')[0] ??
        el.closest<HTMLElement>('[data-section]')?.dataset.section

      const state = useResumeStore.getState()
      const section = state.order.find((name) => name === group)

      if (!section || !state.currentResumeId || !state.isInitialized) return

      setProfileKey(section === 'basics' ? key : undefined)

      const entry = el.closest<HTMLElement>('[data-template-entry]')?.dataset
        .templateEntry

      const { font, spacing, theme } = useResumeConfigStore.getState()

      const fields = collectCheckFields({
        ...getFormPayload(state),
        font,
        spacing,
        theme,
      }).filter((target) => target.section === section)

      const target = fields.find(
        (field) =>
          [section, field.entryId ?? 'singleton', fieldKey(field)].join('/') ===
          key,
      )

      const item = entry
        ? fields.find((field) => field.entryId === entry)
        : undefined

      if (!target && item?.entryId)
        usePreparationUiStore.getState().selectEntry(section, item.entryId)

      usePreparationUiStore
        .getState()
        .requestEdit(
          state.currentResumeId,
          section,
          target && { ...target, quote: '' },
          true,
        )
    }

    root.addEventListener('click', click)

    return () => {
      delete root.dataset.editPaper
      root.removeEventListener('click', click)
    }
  }, [ref, enabled, reduce, mobile])

  // 关闭评论会重新启用纸面交互，只有切换条目才需要定位。
  const revealEntry = useEffectEvent(() => {
    if (editing && enabled && id) scrollTo(section, id)
  })

  useEffect(() => {
    revealEntry()
  }, [section, id])

  if (!enabled || !editing) return

  // 个人信息分散在页眉各处，没有与经历相同的栏目容器。
  if (section === 'basics')
    return profileKey
      ? '[data-comment-node-key="' + CSS.escape(profileKey) + '"]'
      : undefined

  const region = '[data-section="' + CSS.escape(section) + '"]'

  return id
    ? region + ' [data-template-entry="' + CSS.escape(id) + '"]'
    : region
}
