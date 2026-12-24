// @vitest-environment jsdom
import { fireEvent, renderHook } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { useMenuNavigation } from '../use-menu-navigation'

it.each(['vertical', 'horizontal', 'both'] as const)(
  '%s 菜单遵守方向、循环和首尾键，输入法确认不会选中',
  (orientation) => {
    const menu = document.createElement('div')
    const onSelect = vi.fn()
    const onClose = vi.fn()
    const items = ['甲', '乙', '丙']

    const { result, rerender, unmount } = renderHook(
      (query: string) =>
        useMenuNavigation({
          containerRef: { current: menu },
          items,
          orientation,
          onSelect,
          onClose,
          query,
          autoSelectFirstItem: false,
        }),
      { initialProps: '' },
    )

    const press = (key: string, shiftKey = false) =>
      fireEvent.keyDown(menu, { key, shiftKey })

    const current = () => result.current.selectedIndex

    expect(current()).toBe(-1)

    if (orientation !== 'both') {
      expect(
        press(orientation === 'vertical' ? 'ArrowLeft' : 'ArrowDown'),
      ).toBe(true)

      expect(current()).toBe(-1)
    }

    press(orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp')
    expect(current()).toBe(2)
    press(orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown')
    expect(current()).toBe(0)
    press('Tab')
    expect(current()).toBe(1)
    press('Tab', true)
    expect(current()).toBe(0)
    press('End')
    fireEvent.keyDown(menu, { key: 'Enter', isComposing: true })
    expect(onSelect).not.toHaveBeenCalled()
    press('Enter')
    expect(onSelect).toHaveBeenCalledWith('丙')
    press('Home')
    expect(current()).toBe(0)
    rerender('查询')
    expect(current()).toBe(-1)
    press('Tab')
    expect(current()).toBe(0)
    press('Escape')
    unmount()
    press('Escape')
    expect(onClose).toHaveBeenCalledOnce()
  },
)
