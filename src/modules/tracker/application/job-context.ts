import { TrackerProcessError } from '../contracts/errors'
import type { JobContext } from '../contracts/job-reference'

export interface JobContextRepository {
  read(
    owner: string,
    jobId: string,
    includeDescription: boolean,
    signal?: AbortSignal,
  ): Promise<JobContext | null>
  bind(
    owner: string,
    jobId: string,
    resumeId: string,
    expectedResumeId: string | null,
  ): Promise<JobContext | null>
  description(
    owner: string,
    jobId: string,
    resumeId: string,
  ): Promise<string | null>
}

interface JobContextPorts {
  currentOwner(): string | null
  jobs: JobContextRepository
  jobsChanged(owner: string, jobId: string): void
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
  currentOwner,
  jobs,
  jobsChanged,
}: JobContextPorts) {
  function owner() {
    const id = currentOwner()

    if (!id) throw new Error('请先登录')

    return id
  }

  async function readJobContext(
    jobId: string,
    signal?: AbortSignal,
    includeDescription = true,
  ) {
    assertJobId(jobId)

    return requireJob(
      await jobs.read(owner(), jobId, includeDescription, signal),
    )
  }

  async function bindJobResume(
    jobId: string,
    resumeId: string,
    expectedResumeId: string | null,
  ) {
    assertJobId(jobId)

    const userId = owner()
    const saved = await jobs.bind(userId, jobId, resumeId, expectedResumeId)

    if (!saved)
      throw new TrackerProcessError(
        '岗位已删除或关联的简历已更换，请回岗位核实',
        jobId,
      )

    jobsChanged(userId, jobId)

    return saved
  }

  async function readJobContextDescription(
    context: JobContext,
  ): Promise<string> {
    if (context.jdText !== undefined) return context.jdText

    if (!context.resumeId) throw new Error('还没有准备中的简历')

    const text = await jobs.description(
      context.userId,
      context.id,
      context.resumeId,
    )

    if (text === null) throw new Error('岗位描述读取失败，请重试。')

    return text
  }

  return { readJobContext, bindJobResume, readJobContextDescription }
}
