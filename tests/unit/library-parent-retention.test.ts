// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { createStore } from 'zustand'
import useResumeListStore, {
  type ResumeListState,
} from '@/store/resume-library'
import { rememberLibraryItems } from '@/store/resume-library/library/parents'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/lib/supabase/resume/library'

const row = (resume_id: string, parent_resume_id?: string) => ({
  resume_id,
  parent_resume_id,
  type: 'default' as const,
  created_at: '2026-12-18',
})

test('搜索翻页后释放旧摘要，仍保留当前来源、待处理任务和创建中的岗位版本', () => {
  const { getState, setState } = createStore<ResumeListState>()(() => ({
    ...useResumeListStore.getInitialState(),
    libraryParents: {
      source: row('source'),
      creating: row('creating'),
      job: row('job'),
      deleted: null,
    },
    libraryParentErrors: { broken: '读取失败' },
    libraryPendingItems: [row('generating', 'job')],
    derivePendingFor: 'creating',
  }))

  for (let i = 0; i < 100; i++) {
    const items = [
      row('result-' + i),
      row('version', 'source'),
      row('missing', 'deleted'),
      row('retry', 'broken'),
    ]

    rememberLibraryItems(setState, getState, items)
    setState({ libraryItems: items })
  }

  const { libraryParents: parents, libraryParentErrors } = getState()

  expect(parents.source).toEqual(row('source'))
  expect(parents.creating).toEqual(row('creating'))
  expect(parents.job).toEqual(row('job'))
  expect(parents.deleted).toBeNull()
  expect(libraryParentErrors.broken).toBe('读取失败')
  expect(parents['result-99']).toBeDefined()

  expect(Object.keys(parents).length).toBeLessThanOrEqual(
    4 * RESUME_LIBRARY_PAGE_SIZE,
  )

  expect(parents['result-0']).toBeUndefined()
})

test('任务列表展开期间保留来源，关闭后下次翻页可释放', () => {
  const { getState, setState } = createStore<ResumeListState>()(() => ({
    ...useResumeListStore.getInitialState(),
    derivedJobsOpen: true,
    libraryParents: { task: row('task') },
  }))

  for (let i = 0; i < 100; i++)
    rememberLibraryItems(setState, getState, [row('result-' + i)])

  expect(getState().libraryParents.task).toBeDefined()
  setState({ derivedJobsOpen: false })
  rememberLibraryItems(setState, getState, [row('current')])
  expect(getState().libraryParents.task).toBeUndefined()
})
