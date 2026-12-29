import { vi } from 'vitest'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'

const db = vi.hoisted(() => ({
  resume: vi.fn(),
  timeline: vi.fn(),
  snapshot: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  prepareDelete: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  pending: vi.fn(),
  acknowledge: vi.fn(),
  jobs: vi.fn(),
  from: vi.fn(),
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
  user: { currentUser: { id: 'owner' } },
  listeners: new Set<(now: object, previous: object) => void>(),
}))

vi.mock('@/store/user', () => ({
  default: Object.assign((read: (s: object) => unknown) => read(db.user), {
    getState: () => db.user,
    subscribe: (listener: (now: object, previous: object) => void) => {
      db.listeners.add(listener)

      return () => db.listeners.delete(listener)
    },
  }),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { from: db.from },
}))

vi.mock('@/modules/resume/contracts/history-list', () => ({
  HISTORY_PAGE_SIZE: 2,
}))

vi.mock('@/modules/template/application/resume-history', () => ({
  restoreResumeHistoryVersion: db.restore,
  getResumeHistoryResume: db.resume,
  getResumeHistoryVersionSnapshot: db.snapshot,
}))

vi.mock(
  import('@/modules/resume/adapters/history/queries/timeline'),
  async (importOriginal) => ({
    ...(await importOriginal()),
    listHistoryVersionPage: db.timeline,
  }),
)

vi.mock('@/modules/resume/adapters/history/commands', () => ({
  createResumeHistoryVersion: db.create,
  updateResumeHistoryVersion: db.update,
  prepareHistoryVersionDeletion: db.prepareDelete,
  deleteResumeHistoryVersion: db.remove,
  pendingResumeRestores: db.pending,
  acknowledgeResumeRestores: db.acknowledge,
}))

vi.mock('@/modules/tracker/adapters/job-options', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/modules/tracker/adapters/job-options')
  >()),
  listJobOptions: db.jobs,
}))

vi.mock('sonner', () => ({ toast: db.toast }))

export { db }

export const id = '10101010-1234-1234-1234-123456789abc'

const date = '2026-08-23T12:30:00Z'

const templateBinding = {
  source: 'official',
  templateId: 'default',
  templateVersion: 3,
}

export const record = {
  template_binding: templateBinding,
  resume_id: id,
  display_name: '开发简历',
  updated_at: date,
  description: '校园招聘',
  basics: { name: '当前姓名' },
}

export function version(no: number) {
  return {
    id: no,
    resume_id: id,
    version_no: no,
    version_name: '草稿' + no,
    description: null,
    milestone_name: null,
    created_at: date,
    updated_at: date,
    tags: [],
    company_id: null,
    source_type: 'manual' as const,
    submitted_at: null,
    projection_reference_date: '2026-08-23',
    content_hash: 'hash-' + no,
  }
}

export const first = {
  total: 3,
  items: [version(3), version(2)],
  latest: version(3),
}

export const last = { total: 3, items: [version(1)], latest: version(3) }

export const oldSnapshot = buildResumeSnapshot({
  templateBinding,
  basics: { name: '历史姓名' },
})

export function setupDB() {
  vi.clearAllMocks()
  db.resume.mockResolvedValue(record)
  db.pending.mockResolvedValue([])
  db.acknowledge.mockResolvedValue(undefined)

  db.timeline.mockImplementation(async (_id, _filter, page) =>
    page === 1 ? last : first,
  )

  db.snapshot.mockResolvedValue(oldSnapshot)

  db.jobs.mockResolvedValue([
    { id: 'company', company: '示例公司', position: '开发' },
  ])

  db.create.mockImplementation(async (body) => ({ ...version(4), ...body }))

  db.update.mockImplementation(async (_id, original, body) => ({
    ...original,
    ...body,
  }))

  db.restore.mockResolvedValue({ status: 'replayed' })
  db.remove.mockResolvedValue(true)
  db.from.mockReturnValue(query)
  range.mockResolvedValue({ data: [], error: null })
}

export const range = vi.fn()

const query = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  range,
}

export function delayed<T>() {
  let resolve!: (data: T) => void

  const promise = new Promise<T>((done) => {
    resolve = done
  })

  return { resolve, promise }
}

export function switchAccount(id: string) {
  const previous = { ...db.user }

  db.user.currentUser = { id }
  db.listeners.forEach((listener) => listener(db.user, previous))
}
