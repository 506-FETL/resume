import type { KeyboardEvent } from 'react'
import { useLayoutEffect, useState } from 'react'
import type { EditorModel } from './types'

export function useEditorKeys(model: EditorModel, quick = false) {
  const { formData, submitting, handleSubmit, mode } = model

  const confirming =
    mode === 'add' && (model.pendingTerminal || model.duplicateId)

  const [firstField] = useState(() =>
    mode === 'edit'
      ? 'edit-position'
      : !formData.position.trim()
        ? 'add-position'
        : !formData.companyConfirmed
          ? 'add-company'
          : quick
            ? 'add-position'
            : 'add-job-jd',
  )

  useLayoutEffect(() => {
    const field = document.getElementById(firstField)

    field?.focus({ preventScroll: true })

    if (!quick) field?.scrollIntoView?.({ block: 'nearest' })
  }, [firstField, quick])

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target

    if (
      event.nativeEvent.isComposing ||
      !(target instanceof HTMLElement) ||
      !event.currentTarget.contains(target)
    )
      return

    // Radix 在候选退场时仍会 preventDefault，此时 Esc 应交回已收起的输入框。
    if (
      event.defaultPrevented &&
      !(
        event.key === 'Escape' &&
        target.matches('input[role="combobox"][aria-expanded="false"]')
      )
    )
      return

    if (event.key === 'Escape') {
      event.stopPropagation()

      if (submitting || confirming || target.closest('[aria-expanded=true]'))
        return

      event.preventDefault()

      if (model.mode === 'edit') model.handleCancel()
      else model.closeAddDrawer()

      return
    }
    if (
      event.key !== 'Enter' ||
      submitting ||
      confirming ||
      target.closest('button')
    )
      return

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      handleSubmit()

      return
    }
    if (target.hasAttribute('aria-activedescendant')) return

    if (target.id === mode + '-position') {
      event.preventDefault()
      document.getElementById(mode + '-company')?.focus()
    }
    if (
      target.id === mode + '-company' &&
      target.getAttribute('aria-expanded') !== 'true'
    ) {
      event.preventDefault()

      if (!formData.companyConfirmed) target.click()
      else if (quick) handleSubmit()
      else document.getElementById(mode + '-location')?.focus()
    }
  }

  // 组合框会处理 Enter。高亮候选时让它选中，其余情况保留表单的回车跳转与提交。
  function onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
    if (
      event.key !== 'Enter' ||
      !(event.target instanceof HTMLInputElement) ||
      event.target.getAttribute('role') !== 'combobox' ||
      event.target.hasAttribute('aria-activedescendant')
    )
      return

    onKeyDown(event)

    if (event.defaultPrevented) event.stopPropagation()
  }

  return { onKeyDown, onKeyDownCapture }
}
