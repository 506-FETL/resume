import type { KeyboardEvent } from 'react'
import { useLayoutEffect, useState } from 'react'
import type { AddJobController } from '../types'

export function useEditorKeys(model: AddJobController, quick = false) {
  const {
    formData,
    submitting,
    pendingTerminal,
    duplicateId,
    closeAddDrawer,
    handleSubmit,
  } = model

  const [firstField] = useState(() =>
    !formData.position.trim()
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

  return (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target

    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      !(target instanceof HTMLElement) ||
      !event.currentTarget.contains(target)
    )
      return

    if (event.key === 'Escape') {
      event.stopPropagation()

      if (
        submitting ||
        pendingTerminal ||
        duplicateId ||
        target.closest('[aria-expanded=true]')
      )
        return

      event.preventDefault()
      closeAddDrawer()

      return
    }
    if (
      event.key !== 'Enter' ||
      submitting ||
      pendingTerminal ||
      duplicateId ||
      target.closest('button')
    )
      return

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      handleSubmit()

      return
    }
    if (target.hasAttribute('aria-activedescendant')) return

    if (target.id === 'add-position') {
      event.preventDefault()
      document.getElementById('add-company')?.focus()
    }
    if (
      target.id === 'add-company' &&
      target.getAttribute('aria-expanded') !== 'true'
    ) {
      event.preventDefault()

      if (!formData.companyConfirmed) target.click()
      else if (quick) handleSubmit()
      else document.getElementById('add-location')?.focus()
    }
  }
}
