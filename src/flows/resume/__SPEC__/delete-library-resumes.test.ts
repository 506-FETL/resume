import { beforeEach, expect, it, vi } from 'vitest'
import { deleteLibraryResumes } from '../delete-library-resumes'

const state = vi.hoisted(() => ({
  libraryGeneration: 0,
  deleteResumes: vi.fn(),
  resumeId: 'active',
  clearCurrentResume: vi.fn(),
}))

vi.mock('@/store/resume-library', () => ({
  default: { getState: () => state },
}))

vi.mock('@/store/resume/current', () => ({
  default: { getState: () => state },
}))

beforeEach(() => vi.clearAllMocks())

it('只对实际删除且仍为当前稿的记录清理编辑目标', async () => {
  state.deleteResumes.mockResolvedValueOnce({
    removed: ['other'],
    failed: ['active'],
  })

  expect(await deleteLibraryResumes(['active', 'other'])).toEqual(['active'])
  expect(state.clearCurrentResume).not.toHaveBeenCalled()
  state.deleteResumes.mockResolvedValueOnce({ removed: ['active'], failed: [] })
  await deleteLibraryResumes(['active'])
  expect(state.clearCurrentResume).toHaveBeenCalledOnce()
})

it('跨账号代次的删除回执不能清理新会话中的同一编号', async () => {
  state.deleteResumes.mockResolvedValueOnce({ removed: ['active'], failed: [] })

  const done = deleteLibraryResumes(['active'])

  state.libraryGeneration += 2
  await done
  expect(state.clearCurrentResume).not.toHaveBeenCalled()
})
