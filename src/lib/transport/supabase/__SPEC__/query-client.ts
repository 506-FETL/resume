import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { projectWorkspaceChanges } from '@/app/runtime/workspace/project-changes'
import { beforeEach, vi } from 'vitest'

const { db, bucket, notify, changed, resolveRequest } = vi.hoisted(() => {
  const chain = () => vi.fn().mockReturnThis()

  const bucket = {
    getPublicUrl: vi.fn((path: string) => ({
      data: { publicUrl: 'https://example.invalid/avatar/' + path },
    })),
    upload: vi.fn(),
    remove: vi.fn(),
  }

  const resolveRequest = vi.fn()

  const db = {
    auth: { getSession: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() },
    storage: { from: vi.fn(() => bucket) },
    functions: { invoke: vi.fn() },
    from: chain(),
    channel: chain(),
    on: chain(),
    subscribe: chain(),
    removeChannel: vi.fn(),
    rpc: chain(),
    select: chain(),
    insert: chain(),
    upsert: chain(),
    update: chain(),
    delete: chain(),
    eq: chain(),
    ilike: chain(),
    is: chain(),
    not: chain(),
    in: chain(),
    or: chain(),
    order: chain(),
    range: chain(),
    limit: chain(),
    single: chain(),
    maybeSingle: chain(),
    overrideTypes: chain(),
    abortSignal: chain(),
    retry: chain(),
    returns: chain(),
    then: (
      resolve: (value: unknown) => void,
      reject: (error: unknown) => void,
    ) => Promise.resolve(resolveRequest()).then(resolve, reject),
  }

  return { db, bucket, notify: vi.fn(), changed: vi.fn(), resolveRequest }
})

vi.mock('@/lib/transport/supabase/client', () => ({ default: db }))

vi.mock('@/modules/workspace/adapters/changes', () => ({
  notifyWorkspaceChanges: notify,
  sections: ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
}))

vi.mock('@/modules/resume/application/read-events', () => ({
  subscribeResumeReadChanges: vi.fn(() => () => {}),
  notifyResumeReadChanged: changed,
  onResumeReadFailure: vi.fn(() => () => {}),
}))

projectWorkspaceChanges()

export { db, bucket, notify, changed, resolveRequest }

export const user = (id = 'owner', avatar_url?: string) => ({
  data: {
    session: {
      user: { id, user_metadata: { avatar_url } },
      access_token: 'local',
    },
  },
})

export const result = (data: unknown, error: unknown = null) =>
  resolveRequest.mockReturnValueOnce({ data, error })

export const reject = (message: string, extra: Record<string, unknown> = {}) =>
  result(null, { message, ...extra })

beforeEach(() => {
  useUserStore
    .getState()
    .setCurrentUser(user().data.session.user as unknown as SupabaseUser)

  vi.clearAllMocks()
  resolveRequest.mockReset()
  db.auth.getSession.mockResolvedValue(user())

  resolveRequest.mockImplementation(() => {
    throw new Error('缺少数据库响应')
  })
})
