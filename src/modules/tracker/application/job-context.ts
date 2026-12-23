import { TrackerProcessError } from '../contracts/errors'
import type { AccountGuard, TrackerAccountScope } from '../contracts/account'
import type { JobContext } from '../contracts/job-reference'

export interface JobContextRepository {
  read(
    owner: string,
    jobId: string,
    includeDescription: boolean,
    signal?: AbortSignal,
  ): Promise<JobContext | null>
  ownsResume(owner: string, resumeId: string): Promise<boolean>
  bind(
    owner: string,
    jobId: string,
    resumeId: string,
    expectedResumeId?: string | null,
  ): Promise<JobContext | null>
  description(
    owner: string,
    jobId: string,
    resumeId: string,
  ): Promise<string | null>
}

interface JobContextPorts {
  account: AccountGuard
  currentUser(): Promise<{ id: string } | null>
  jobs: JobContextRepository
  jobsChanged(owner: string): void
}

function assertJobId(jobId: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      jobId,
    )
  )
    throw new Error('岗位地址无效')
}

function requireJob(job: JobContext | null) {
  if (!job) throw new Error('岗位不存在或你没有访问权限')

  return job
}

export function createJobContext({
  account,
  currentUser,
  jobs,
  jobsChanged,
}: JobContextPorts) {
  const descriptions = new WeakMap<
    JobContext,
    { scope: TrackerAccountScope; request: Promise<string> }
  >()

  async function readJobContext(
    jobId: string,
    signal?: AbortSignal,
    includeDescription = true,
  ) {
    assertJobId(jobId)

    const scope = account.getTrackerAccountScope()
    const user = await currentUser()

    account.createTrackerAccountGuard(scope)(user?.id ?? null)

    const job = await jobs.read(user!.id, jobId, includeDescription, signal)

    account.assertTrackerAccountScope(scope)

    return requireJob(job)
  }

  async function bindJobResume(
    jobId: string,
    resumeId: string,
    isCurrent: () => boolean = () => true,
    expectedResumeId?: string | null,
  ) {
    assertJobId(jobId)

    const scope = account.getTrackerAccountScope()
    const user = await currentUser()
    const guard = account.createTrackerAccountGuard(scope)

    function checkTarget() {
      guard(user?.id ?? null)

      if (!isCurrent())
        throw new TrackerProcessError('岗位已切换，请回原岗位核实关联')
    }

    checkTarget()

    const owns = await jobs.ownsResume(user!.id, resumeId)

    checkTarget()

    if (!owns)
      throw new TrackerProcessError('只能关联自己的云端简历', null, 'forbidden')

    let job = await jobs.bind(user!.id, jobId, resumeId, expectedResumeId)

    checkTarget()

    if (!job && expectedResumeId !== undefined) {
      // 原请求已成功但回执丢失时只读回结果，其他新绑定不能被旧操作覆盖。
      job = await jobs.read(user!.id, jobId, true)
      checkTarget()

      if (job && job.resumeId !== resumeId)
        throw new TrackerProcessError(
          '岗位关联的简历已更换，请回岗位核实',
          jobId,
        )
    }

    const saved = requireJob(job)

    if (
      saved.id !== jobId ||
      saved.userId !== user!.id ||
      saved.resumeId !== resumeId
    )
      throw new TrackerProcessError('未能核实岗位关联，请重新打开岗位')

    jobsChanged(user!.id)

    return saved
  }

  async function readJobContextDescription(
    context: JobContext,
  ): Promise<string> {
    const scope = account.getTrackerAccountScope()

    account.createTrackerAccountGuard(scope)(context.userId)

    if (context.jdText !== undefined) return context.jdText

    if (!context.resumeId) throw new Error('还没有准备中的简历')

    const cached = descriptions.get(context)

    if (cached?.scope === scope) return cached.request

    const request: Promise<string> = jobs
      .description(context.userId, context.id, context.resumeId)
      .then((text) => {
        account.assertTrackerAccountScope(scope)

        if (text === null) throw new Error('岗位描述读取失败，请重试。')

        return text
      })
      .catch((error: unknown) => {
        if (descriptions.get(context)?.request === request)
          descriptions.delete(context)

        throw error
      })

    descriptions.set(context, { scope, request })

    return request
  }

  return { readJobContext, bindJobResume, readJobContextDescription }
}
