import { expect, it, vi } from 'vitest'
import { createJobContext } from '../job-context'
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
  const jobs = {
    read: vi.fn(async () => job),
    bind: vi.fn(async (): Promise<JobContext | null> => job),
    description: vi.fn(async () => '文本'),
  }

  const jobsChanged = vi.fn()

  const currentOwner = vi.fn<() => string | null>(() => job.userId)
  const context = createJobContext({ currentOwner, jobs, jobsChanged })

  return { context, jobs, jobsChanged, currentOwner }
}

it('未登录不发起请求，登录后一次绑定并发布本账号的变更', async () => {
  const { context, jobs, jobsChanged, currentOwner } = setup()

  currentOwner.mockReturnValueOnce(null)
  await expect(context.readJobContext(job.id)).rejects.toThrow('请先登录')
  expect(jobs.read).not.toHaveBeenCalled()
  await context.bindJobResume(job.id, 'resume', null)

  expect(jobs.bind).toHaveBeenCalledExactlyOnceWith(
    'owner',
    job.id,
    'resume',
    null,
  )

  expect(jobsChanged).toHaveBeenCalledExactlyOnceWith('owner')
})

it('岗位已带描述就直接显示，否则只读取对应岗位和简历', async () => {
  const { context, jobs } = setup()

  await expect(
    context.readJobContextDescription({ ...job, jdText: '随岗位返回' }),
  ).resolves.toBe('随岗位返回')

  expect(jobs.description).not.toHaveBeenCalled()
  await expect(context.readJobContextDescription(job)).resolves.toBe('文本')

  expect(jobs.description).toHaveBeenCalledExactlyOnceWith(
    job.userId,
    job.id,
    job.resumeId,
  )
})

it('原值不匹配时不重试写入，不发布变更', async () => {
  const { context, jobs, jobsChanged } = setup()

  jobs.bind.mockResolvedValueOnce(null)

  await expect(context.bindJobResume(job.id, 'resume', 'old')).rejects.toThrow(
    '已更换',
  )

  expect(jobs.bind).toHaveBeenCalledExactlyOnceWith(
    'owner',
    job.id,
    'resume',
    'old',
  )

  expect(jobs.read).not.toHaveBeenCalled()
  expect(jobsChanged).not.toHaveBeenCalled()
})
