// @vitest-environment jsdom
import {
  act,
  render,
  renderHook,
  screen,
  fireEvent,
} from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import config from '@/modules/resume/store/config'
import { useSpacingSettings } from '../use-spacing-settings'
import { FINE_SPACING_FIELDS } from '../fields'

const [section, line] = FINE_SPACING_FIELDS

function start() {
  const hook = renderHook(() => useSpacingSettings())

  act(() => hook.result.current.handleOpenChange(true))
  act(() => hook.result.current.handleFineModeChange(true))

  return hook
}

afterEach(() => config.setState(config.getInitialState(), true))

test('细调只影响预览，越界数值禁止确认，更正后保存', () => {
  const { result } = start()
  const before = config.getState().spacing

  act(() => result.current.handleDraftChange(section, '23.5'))
  expect(config.getState().spacing).toEqual(before)
  expect(config.getState().spacingPreview?.sectionSpacing).toBe(23.5)
  act(() => result.current.handleDraftChange(line, '4'))
  expect(result.current.allFieldsValid).toBe(false)
  act(() => result.current.handleConfirm())
  expect(result.current.open).toBe(true)
  act(() => result.current.handleDraftChange(line, '1.72'))
  act(() => result.current.handleConfirm())

  expect(config.getState().spacing).toMatchObject({
    lineHeight: 1.72,
    sectionSpacing: 23.5,
  })

  expect(config.getState().spacingPreview).toBeNull()
  expect(result.current.open).toBe(false)
})

test('未保存的草稿保护关闭和模式切换，放弃后恢复基线，卸载清理预览', () => {
  const { result, unmount } = start()
  const before = config.getState().spacing

  act(() => result.current.handleDraftChange(line, ''))

  const event = new Event('dismiss', { cancelable: true })

  act(() => result.current.handleProtectedDismiss(event))
  expect(event.defaultPrevented).toBe(true)
  expect(result.current.pendingExit).toBe('close')
  act(() => result.current.setPendingExit(null))
  act(() => result.current.handleFineModeChange(false))
  expect(result.current.pendingExit).toBe('coarse')
  act(() => result.current.handleDiscardChanges())
  expect(result.current.fineMode).toBe(false)
  expect(config.getState().spacing).toEqual(before)
  act(() => result.current.handleFineModeChange(true))
  act(() => result.current.handleDraftChange(line, '2'))
  unmount()
  expect(config.getState().spacingPreview).toBeNull()
})

test('Tab 键正反向循环，跳过禁用的控件', () => {
  const { result } = start()

  render(
    <div onKeyDown={result.current.handleMenuKeyDown}>
      <button>首项</button>
      <button disabled>禁用</button>
      <input />
    </div>,
  )

  const first = screen.getByText('首项')
  const last = screen.getByRole('textbox')

  first.focus()
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
  expect(last).toHaveFocus()
  fireEvent.keyDown(last, { key: 'Tab' })
  expect(first).toHaveFocus()
  act(() => result.current.handleOpenChange(false))
  expect(result.current.open).toBe(false)
})
