import { useJobContextStore as jobs } from '@/modules/tracker/store/job-context'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  deleteLibraryResumes,
  prepareLibraryDeletion,
} from '../delete-library-resumes'

const state = vi.hoisted(() => ({
  impact: vi.fn(),
  deleteResumes: vi.fn(),
  resumeId: 'active',
  clearCurrentResume: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/deletion', () => ({
  readResumeDeletionImpact: state.impact,
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: { getState: () => state },
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: () => state },
}))

const active = 'active'
const other = 'other'

beforeEach(() => {
  vi.clearAllMocks()
})

const impact = {
  versions: 3,
  shares: 2,
  comments: 1,
  jobs: 2,
}

const local = 'local-1'

it('混合删除只核对云端记录，汇总实际关联影响且标明不可用项', async () => {
  state.impact.mockResolvedValueOnce(new Map([[active, impact]]))

  const preview = await prepareLibraryDeletion([active, local, other])

  expect(state.impact).toHaveBeenCalledExactlyOnceWith(['active', 'other'])

  expect(preview.targets).toEqual([active, local])

  expect(preview.consequence).toBe(
    '3 个历史版本、2 个分享链接、1 条评论也会一并删除。2 个岗位将解除简历关联。1 份云端简历不可用，将跳过。',
  )

  expect(state.deleteResumes).not.toHaveBeenCalled()
})

it('只删除本地稿不查云端，云端全不可见时不开放确认', async () => {
  expect(await prepareLibraryDeletion([local])).toEqual({
    targets: [local],
    consequence: '',
  })

  expect(state.impact).not.toHaveBeenCalled()
  state.impact.mockResolvedValueOnce(new Map())
  await expect(prepareLibraryDeletion([active])).rejects.toThrow('暂不可删除')
  expect(state.deleteResumes).not.toHaveBeenCalled()
})

const job = {
  id: 'job',
  userId: 'owner',
  company: '公司',
  position: '开发',
  jdText: '要求',
  resumeId: 'active',
  resumeName: '准备稿',
  resumeType: null,
}

afterEach(() => {
  jobs.getState().setContext(null)
})

it('只清空已删除简历的编辑目标和岗位关联，保留岗位本身', async () => {
  jobs.getState().setContext(job)
  state.deleteResumes.mockResolvedValueOnce([other])
  expect(await deleteLibraryResumes([active, other])).toEqual([other])
  expect(jobs.getState().context).toEqual(job)
  expect(state.clearCurrentResume).not.toHaveBeenCalled()

  state.deleteResumes.mockResolvedValueOnce([active])
  await deleteLibraryResumes([active])
  expect(state.clearCurrentResume).toHaveBeenCalledOnce()

  expect(jobs.getState().context).toEqual({
    ...job,
    resumeName: null,
    resumeType: null,
    resumeId: null,
  })
})

it('等待期间改选其他简历时保留新绑定', async () => {
  jobs.getState().setContext(job)
  state.deleteResumes.mockResolvedValueOnce([active])

  const done = deleteLibraryResumes([active])

  jobs.getState().setContext({ ...job, resumeId: other })
  await done
  expect(jobs.getState().context?.resumeId).toBe(other)
})
