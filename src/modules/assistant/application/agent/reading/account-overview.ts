const RESUME_SAMPLE_SIZE = 10

interface OverviewPorts {
  countLocal(): Promise<number>
  readLocal(
    limit: number,
  ): Promise<
    { resume_id: string; display_name?: string | null; type: string }[]
  >
  readCloud(
    ownerId: string,
    limit: number,
  ): PromiseLike<{
    data:
      | { resume_id: string; display_name?: string | null; type: string }[]
      | null
    count: number | null
    error: unknown
  }>
  jobCounts(
    ownerId: string,
  ): Promise<{ total: number; statuses: Record<string, number> }>
}

export function createOverviewReader(ports: OverviewPorts) {
  async function readResumeOverview(ownerId: string | null) {
    const [cloud, localCount] = await Promise.all([
      ownerId
        ? ports.readCloud(ownerId, RESUME_SAMPLE_SIZE)
        : { data: [], count: 0, error: null },
      ports.countLocal(),
    ])

    if (cloud.error) throw cloud.error
    if (cloud.count === null || !Array.isArray(cloud.data))
      throw new Error('未能读取简历数量和摘要')

    const items = cloud.data.map((row) => ({
      id: row.resume_id,
      name: row.display_name,
      type: row.type,
      storage: 'cloud',
    }))

    const remaining = RESUME_SAMPLE_SIZE - items.length

    if (remaining > 0 && localCount > 0) {
      const local = await ports.readLocal(remaining)

      items.push(
        ...local.map((row) => ({
          id: row.resume_id,
          name: row.display_name,
          type: row.type,
          storage: 'local',
        })),
      )
    }

    return { total: cloud.count + localCount, items }
  }

  async function readJobOverview(ownerId: string | null) {
    if (!ownerId) throw new Error('用户未登录')

    return ports.jobCounts(ownerId)
  }

  return { readResumeOverview, readJobOverview }
}
