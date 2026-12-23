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

const active = { id: 'active', revision: 'r1' }
const other = { id: 'other', revision: 'r2' }

beforeEach(() => vi.clearAllMocks())

it('只对实际删除且仍为当前稿的记录清理编辑目标', async () => {
  state.deleteResumes.mockResolvedValueOnce({
    removed: ['other'],
    unknown: ['active'],
  })

  expect(await deleteLibraryResumes([active, other])).toEqual({
    removed: ['other'],
    unknown: ['active'],
  })

  expect(state.deleteResumes).toHaveBeenCalledWith([active, other])
  expect(state.clearCurrentResume).not.toHaveBeenCalled()

  state.deleteResumes.mockResolvedValueOnce({
    removed: ['active'],
    unknown: [],
  })

  await deleteLibraryResumes([active])
  expect(state.clearCurrentResume).toHaveBeenCalledOnce()
})

it('跨账号代次的删除回执不能清理新会话中的同一编号', async () => {
  state.deleteResumes.mockResolvedValueOnce({
    removed: ['active'],
    unknown: [],
  })

  const done = deleteLibraryResumes([active])

  state.libraryGeneration += 2
  await done
  expect(state.clearCurrentResume).not.toHaveBeenCalled()
})
