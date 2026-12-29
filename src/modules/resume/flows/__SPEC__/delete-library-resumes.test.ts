import { useJobContextStore as jobs } from '@/modules/tracker/store/job-context'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  deleteLibraryResumes,
  prepareLibraryDeletion,
} from '../delete-library-resumes'

const state = vi.hoisted(() => ({
  libraryGeneration: 0,
  libraryAccountId: 'owner' as string | null,
  impact: vi.fn(),
  readJob: vi.fn(),
  deleteResumes: vi.fn(),
  resumeId: 'active',
  clearCurrentResume: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/deletion', () => ({
  readResumeDeletionImpact: state.impact,
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  readJobContext: state.readJob,
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: { getState: () => state },
}))

vi.mock('@/modules/resume/store/current', () => ({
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

it.each([
  { removed: ['active'], unknown: [], resumeId: null },
  { removed: ['active'], unknown: ['other'], resumeId: 'external' },
])(
  '确认删除原关联后只读取一次岗位，保留真实的后续关联 $resumeId',
  async ({ removed, unknown, resumeId }) => {
    jobs.getState().setContext(job)

    const fresh = { ...job, resumeId }

    state.readJob.mockResolvedValueOnce(fresh)
    state.deleteResumes.mockResolvedValueOnce({ removed, unknown })
    await deleteLibraryResumes(unknown.length ? [active, other] : [active])
    expect(state.readJob).toHaveBeenCalledExactlyOnceWith('job')
    expect(jobs.getState().context).toBe(fresh)
  },
)

it('删除结果未知或等待回执期间切换岗位时不读回原岗位', async () => {
  jobs.getState().setContext(job)

  state.deleteResumes.mockResolvedValueOnce({
    removed: ['other'],
    unknown: ['active'],
  })

  await deleteLibraryResumes([active, other])
  expect(jobs.getState().context).toBe(job)

  state.deleteResumes.mockResolvedValueOnce({
    removed: ['active'],
    unknown: [],
  })

  const done = deleteLibraryResumes([active])
  const next = { ...job, id: 'next' }

  jobs.getState().setContext(next)
  await done
  expect(state.readJob).not.toHaveBeenCalled()
  expect(jobs.getState().context).toBe(next)
})

it('删除已提交，岗位回读失败或迟到不把原绑定猜成空值，也不覆盖新选择', async () => {
  jobs.getState().setContext(job)

  const result = { removed: ['active'], unknown: [] }

  state.deleteResumes.mockResolvedValue(result)
  state.readJob.mockRejectedValueOnce(Error('岗位读取失败'))
  await expect(deleteLibraryResumes([active])).resolves.toEqual(result)
  expect(jobs.getState().context).toBe(job)

  const pending = deferred<typeof job>()

  state.readJob.mockReturnValueOnce(pending.promise)

  const done = deleteLibraryResumes([active])

  await vi.waitFor(() => expect(state.readJob).toHaveBeenCalledTimes(2))

  const next = { ...job, resumeId: 'next' }

  jobs.getState().setContext(next)
  pending.resolve(job)
  await done
  expect(jobs.getState().context).toBe(next)
})
