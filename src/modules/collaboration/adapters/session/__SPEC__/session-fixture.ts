import { afterEach, beforeEach, vi } from 'vitest'
import type { CollaborationCallbacks } from '@/modules/resume/contracts/collaboration'
import { useCollaborationStore as useStore } from '@/modules/collaboration/store/session'

const { invoke, form, rich, adapter } = vi.hoisted(() => {
  const adapter = {
    peerId: 'me',
    whenReady: vi.fn(async () => undefined),
    isReady: vi.fn(() => true),
    getPeers: () => [
      { peerId: 'first', metadata: { userId: 'a', name: ' 初夏 ' } },
    ],
  }

  const form = {
    currentResumeId: 'cv',
    syncError: '',
    syncToSupabase: vi.fn(async (): Promise<void> => undefined),
    docManager: {
      getHandle: vi.fn(() => true),
      canPersist: vi.fn(() => true),
      getDocumentUrl: () => 'automerge:test',
      enableCollaboration: vi.fn(
        async (_id: string, _callbacks: CollaborationCallbacks) => ({
          activationId: 7,
          adapter,
        }),
      ),
      disableCollaboration: vi.fn(),
      getCollaborationSessionId: vi.fn(() => 'invite'),
      broadcastCollaborationEvent: vi.fn(async () => undefined),
    },
  }

  return {
    form,
    adapter,
    rich: { start: vi.fn(), stop: vi.fn(), flushMirror: vi.fn() },
    invoke: vi.fn(),
  }
})

vi.mock('@/modules/resume/store/form', () => ({
  default: { getState: () => form },
}))

vi.mock('../../../store/editor-session', () => ({
  default: { getState: () => rich },
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: { getSession: async () => ({ data: { session: {} } }) },
    functions: { invoke },
  },
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), warning: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

const params = { resumeId: 'cv', userId: 'u', userName: '小满' }
const invite = { ...params, sessionId: 'invite' }
const doc = form.docManager
const get = useStore.getState
const callbacks = () => doc.enableCollaboration.mock.calls.at(-1)![1]
const ok = (data: unknown) => ({ data: { ok: true, data } })

const leave = () =>
  invoke.mock.calls
    .filter(([, opts]) => opts.body.op === 'leave_collaboration_session')
    .map(([, opts]) => opts.body)

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.resetAllMocks()
  form.syncError = ''
  form.currentResumeId = 'cv'

  invoke.mockImplementation(async (_name, { body }) =>
    ok({
      ...body,
      protocolVersion: 2,
      revoked: true,
      hostLeaseId: 'host-key',
      accessToken: 'lease',
      bootstrap: { documentData: 'cv' },
    }),
  )
})

afterEach(async () => {
  await get().stopSharing({ bestEffort: true })
  useStore.setState(useStore.getInitialState(), true)
  sessionStorage.clear()
  vi.useRealTimers()
})

export async function connectGuest() {
  const prepared = await get().prepareGuestSession(invite)

  get().markGuestSessionHydrating(prepared)
  doc.canPersist.mockReturnValue(false)
  await get().connectPreparedGuestSession(prepared)
}

export {
  invoke,
  form,
  rich,
  adapter,
  params,
  invite,
  doc,
  get,
  callbacks,
  ok,
  leave,
}
