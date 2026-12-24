import type {
  ApplicationStatus,
  BoardPlacement,
  BoardPlacementPayload,
  JobApplication,
} from '../../contracts/jobs'

export type { BoardPlacement } from '../../contracts/jobs'

export interface PendingBoardMove {
  status: ApplicationStatus
  placement: BoardPlacement
  task: Promise<void>
}

// 流程读取和串行保存期间只投影看板位置，保留真实流程和版本作为写入基线。
export function projectBoardJob(
  job: JobApplication,
  moves: ReadonlyMap<string, PendingBoardMove>,
) {
  const move = moves.get(job.id)

  if (
    !move ||
    (job.status === move.status && job.board_rank === move.placement.rank)
  )
    return job

  return { ...job, status: move.status, board_rank: move.placement.rank }
}

export function boardRank(job: JobApplication) {
  return job.board_rank ?? String(Date.parse(job.created_at) || 0)
}

// PostgreSQL numeric 的相邻值可能比 JS 浮点数的最小间距还小。
function scaled(a: string, b: string) {
  const digits = Math.max(
    a.split('.')[1]?.length ?? 0,
    b.split('.')[1]?.length ?? 0,
  )

  const integer = (value: string) => {
    const [whole, fraction = ''] = value.split('.')

    return BigInt(whole + fraction.padEnd(digits, '0'))
  }

  return { left: integer(a), right: integer(b), digits }
}

function decimal(n: bigint, digits: number) {
  if (!digits) return String(n)

  const sign = n < 0 ? '-' : ''
  const value = String(n < 0 ? -n : n).padStart(digits + 1, '0')
  const fraction = value.slice(-digits).replace(/0+$/, '')

  return sign + value.slice(0, -digits) + (fraction ? '.' + fraction : '')
}

export function compareBoardJobs(a: JobApplication, b: JobApplication) {
  const x = boardRank(a)
  const y = boardRank(b)
  const order = Number(y) - Number(x)

  if (order) return order
  if (x !== y) {
    const { left, right } = scaled(x, y)

    if (left !== right) return left > right ? -1 : 1
  }

  return b.id.localeCompare(a.id)
}

function between(previous?: JobApplication, next?: JobApplication) {
  if (previous && next) {
    const { left, right, digits } = scaled(boardRank(previous), boardRank(next))

    return decimal((left + right) * 5n, digits + 1)
  }

  const anchor = previous ?? next!
  const { left, right, digits } = scaled(boardRank(anchor), '1024')

  return decimal(previous ? left - right : left + right, digits)
}

export function boardPlacement(
  job: JobApplication,
  column: JobApplication[],
  destinationIndex: number,
): BoardPlacement {
  const others = column.filter((item) => item.id !== job.id)
  const index = Math.min(Math.max(destinationIndex, 0), others.length)
  const previous = others[index - 1]
  const next = others[index]

  return {
    source: job.status,
    expectedWorkflowRevision: job.workflow_revision,
    beforeId: next?.id ?? null,
    afterId: previous?.id ?? null,
    rank: others.length ? between(previous, next) : boardRank(job),
  }
}

export function placementPayload(
  job: JobApplication,
  placement: BoardPlacement,
): BoardPlacementPayload {
  return {
    source: placement.source,
    beforeId: placement.beforeId,
    afterId: placement.afterId,
    expectedRank: job.board_rank,
    expectedWorkflowRevision: job.workflow_revision,
    expectedUpdatedAt: job.updated_at,
  }
}
