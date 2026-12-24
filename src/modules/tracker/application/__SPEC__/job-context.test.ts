import { expect, it, vi } from 'vitest'
import { createJobContext } from '../job-context'
import type { TrackerAccountScope } from '../../contracts/account'
import type { JobContext } from '../../contracts/job-reference'

const job: JobContext = {
  id: '12345678-a111-4444-a333-0123456789ab',
  userId: 'owner',
  company: '单位',
  position: '前端',
  resumeId: 'resume',
  resumeName: '原稿',
  resumeType: null,
}

function setup() {
  let scope: TrackerAccountScope = { userId: job.userId, generation: 0 }

  const assertTrackerAccountScope = (request: TrackerAccountScope) => {
    if (request !== scope) throw new Error('账号已切换')
  }

  const switchTo = (userId: string) => {
    scope = { userId, generation: scope.generation + 1 }
  }

  const jobs = {
    read: vi.fn(async () => job),
    ownsResume: vi.fn(async () => true),
    bind: vi.fn(async (): Promise<JobContext | null> => job),
    description: vi.fn(async () => '文本'),
  }

  const jobsChanged = vi.fn()

  const currentUser = vi
    .fn<() => Promise<{ id: string } | null>>()
    .mockResolvedValue({ id: job.userId })

  const context = createJobContext({
    account: {
      getTrackerAccountScope: () => scope,
      assertTrackerAccountScope,
      createTrackerAccountGuard: (request) => (userId) => {
        assertTrackerAccountScope(request)

        if (!userId || request.userId !== userId) throw new Error('身份无效')
      },
    },
    currentUser,
    jobs,
    jobsChanged,
  })

  return { context, jobs, jobsChanged, currentUser, switchTo }
}

it('A 切换到 B 再返回 A，旧的归属确认不能触发绑定', async () => {
  const { context, jobs, jobsChanged, switchTo } = setup()

  jobs.ownsResume.mockImplementationOnce(async () => {
    switchTo('other')
    switchTo('owner')

    return true
  })

  await expect(
    context.bindJobResume(job.id, 'resume', () => true, null),
  ).rejects.toThrow('账号已切换')

  expect(jobs.bind).not.toHaveBeenCalled()
  expect(jobsChanged).not.toHaveBeenCalled()
  await context.bindJobResume(job.id, 'resume', () => true, null)
  expect(jobs.bind).toHaveBeenCalledWith('owner', job.id, 'resume', null)
  expect(jobsChanged).toHaveBeenCalledTimes(1)
})

it('未登录不发起岗位请求，绑定后账号变化不向新账号发布通知', async () => {
  const { context, jobs, jobsChanged, currentUser, switchTo } = setup()

  currentUser.mockResolvedValueOnce(null)
  await expect(context.readJobContext(job.id)).rejects.toThrow('身份无效')
  expect(jobs.read).not.toHaveBeenCalled()

  jobs.bind.mockImplementationOnce(async () => {
    switchTo('other')

    return job
  })

  await expect(
    context.bindJobResume(job.id, 'resume', () => true, null),
  ).rejects.toThrow('账号已切换')

  expect(jobsChanged).not.toHaveBeenCalled()
})

it('延后读取的描述以当前岗位和账号代次复用，不能返回先前登录的结果', async () => {
  const { context, jobs, switchTo } = setup()
  const read = () => context.readJobContextDescription(job)

  await expect(Promise.all([read(), read()])).resolves.toEqual(['文本', '文本'])
  expect(jobs.description).toHaveBeenCalledTimes(1)
  switchTo('other')
  await expect(read()).rejects.toThrow('身份无效')
  switchTo('owner')
  jobs.description.mockResolvedValueOnce('新文本')
  await expect(read()).resolves.toBe('新文本')
  expect(jobs.description).toHaveBeenCalledTimes(2)
})

it('绑定条件不匹配时核实同一条结果，拒绝覆盖后来换上的简历', async () => {
  const { context, jobs, jobsChanged } = setup()

  jobs.bind.mockResolvedValueOnce(null).mockResolvedValueOnce(null)

  await expect(
    context.bindJobResume(job.id, 'resume', () => true, 'old'),
  ).resolves.toEqual(job)

  expect(jobs.bind).toHaveBeenCalledWith('owner', job.id, 'resume', 'old')

  jobs.read.mockResolvedValueOnce({ ...job, resumeId: 'other' })

  await expect(
    context.bindJobResume(job.id, 'resume', () => true, 'old'),
  ).rejects.toThrow('已更换')

  expect(jobsChanged).toHaveBeenCalledTimes(1)
})
