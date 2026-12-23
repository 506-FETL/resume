import { beforeEach, expect, it, vi } from 'vitest'
import {
  deleteLibraryResumes,
  prepareLibraryDeletion,
} from '../delete-library-resumes'

const state = vi.hoisted(() => ({
  libraryGeneration: 0,
  libraryAccountId: 'owner' as string | null,
  impact: vi.fn(),
  deleteResumes: vi.fn(),
  resumeId: 'active',
  clearCurrentResume: vi.fn(),
}))

vi.mock('@/composition/resume/content/cloud-changes', () => ({
  readResumeDeletionImpact: state.impact,
}))

vi.mock('@/store/resume-library', () => ({
  default: { getState: () => state },
}))

vi.mock('@/store/resume/current', () => ({
  default: { getState: () => state },
}))

const active = { id: 'active', revision: 'r1' }
const other = { id: 'other', revision: 'r2' }

beforeEach(() => {
  vi.clearAllMocks()
  state.libraryAccountId = 'owner'
  state.libraryGeneration = 0
})

const impact = {
  revision: 'r1',
  versions: 3,
  shares: 2,
  comments: 1,
  jobs: 2,
  dependent: true,
}

const local = { id: 'local-1', revision: 'r0' }

it('混合删除只核对云端记录，汇总实际关联影响且标明不可用项', async () => {
  state.impact.mockResolvedValueOnce(new Map([[active.id, impact]]))

  const preview = await prepareLibraryDeletion([active, local, other])

  expect(state.impact).toHaveBeenCalledExactlyOnceWith('owner', [
    'active',
    'other',
  ])

  expect(preview.targets).toEqual([{ ...active, impact }, local, other])

  expect(preview.consequence).toBe(
    '3 个历史版本、2 个分享链接、1 条评论也会一并删除。2 个岗位将解除简历关联。1 份云端简历不可用，将跳过。',
  )

  expect(state.deleteResumes).not.toHaveBeenCalled()
})

it('访客可以准备本地删除，包含云端记录时必须先核对账号', async () => {
  state.libraryAccountId = null

  await expect(prepareLibraryDeletion([local])).resolves.toEqual({
    targets: [local],
    consequence: '',
  })

  await expect(prepareLibraryDeletion([local, active])).rejects.toThrow(
    '请先登录',
  )

  expect(state.impact).not.toHaveBeenCalled()
})

it('核对期间切换账号或全部云端记录已消失，无法据此确认删除', async () => {
  state.impact.mockImplementationOnce(async () => {
    state.libraryGeneration++

    return new Map([[active.id, impact]])
  })

  await expect(prepareLibraryDeletion([active])).rejects.toThrow(
    '登录状态已改变',
  )

  state.impact.mockResolvedValueOnce(new Map())
  await expect(prepareLibraryDeletion([active])).rejects.toThrow('暂不可删除')
  expect(state.deleteResumes).not.toHaveBeenCalled()
})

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
