import { hasValidMaintenanceToken } from '../shared/auth/maintenance-auth.ts'
import { UUID } from './constants.ts'

export async function readCleanupOwner(request: Request, token: string) {
  if (token.length < 32 || !hasValidMaintenanceToken(request, token))
    return null

  const body = await request.json().catch(() => null)

  return body &&
    typeof body.owner === 'string' &&
    UUID.test(body.owner) &&
    Object.keys(body).length === 1
    ? (body.owner as string)
    : null
}

// 单次请求只接续有限批次。预算只限制开启下一批，已经发出的删除必须回查。
const MAX_BATCHES = 5
const BUDGET_MS = 10_000

export async function cleanupDeletedSubmissionFiles(
  owner: string,
  readQueue: () => Promise<unknown>,
  remove: (paths: string[]) => Promise<{ error: unknown }>,
) {
  async function readPaths() {
    const paths = await readQueue()

    if (
      !Array.isArray(paths) ||
      !paths.every(
        (path): path is string =>
          typeof path === 'string' && path.startsWith(owner + '/'),
      )
    )
      throw new Error('未能确认待清理文件')

    return paths
  }

  try {
    const deadline = performance.now() + BUDGET_MS
    let paths = await readPaths()

    for (let batch = 0; paths.length && batch < MAX_BATCHES; batch++) {
      if (performance.now() >= deadline) return { pending: true }

      const { error } = await remove(paths)

      if (error) return { pending: true }

      const previous = new Set(paths)

      paths = await readPaths()

      if (paths.some((path) => previous.has(path))) return { pending: true }
    }

    return { pending: paths.length > 0 }
  } catch {
    // 岗位删除已提交。清理失败保留队列，不改变删除结果。
    return { pending: true }
  }
}
