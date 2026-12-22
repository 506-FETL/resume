// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { useEditorSnapshot } from '../use-editor-snapshot'
import useResumeStore from '@/store/resume/form'
import useResumeConfigStore from '@/store/resume/config'

vi.mock('@/store/resume/form', async () => {
  const { create } = await import('zustand')

  const { mapSourceToPersistedSnapshot } =
    await import('@/store/resume/helpers/transform')

  return {
    default: create(() =>
      mapSourceToPersistedSnapshot({
        templateBinding: {
          templateId: 'default',
          templateVersion: 3,
          source: 'official',
        },
      }),
    ),
  }
})

test('栏目切换、保存进度和试调间距不重算快照，正文和确认排版会刷新', () => {
  const read = vi.fn()

  const { result } = renderHook(() => {
    read()

    return useEditorSnapshot()
  })

  const original = result.current

  act(() => {
    useResumeStore.setState({ activeTabId: 'edu_background', isSyncing: true })
    useResumeConfigStore.getState().beginSpacingPreview()
    useResumeConfigStore.getState().updateSpacingPreview({ lineHeight: 1.85 })
  })

  expect(read).toHaveBeenCalledTimes(1)
  expect(result.current).toBe(original)
  act(() => useResumeConfigStore.getState().commitSpacingPreview())
  expect(result.current?.spacing.lineHeight).toBe(1.85)

  act(() =>
    useResumeStore.setState(({ basics }) => ({
      basics: { ...basics, name: '林知秋' },
    })),
  )

  expect(result.current?.basics.name).toBe('林知秋')
})
