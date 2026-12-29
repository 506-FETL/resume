import { createRoot } from 'react-dom/client'
import { useEffect } from 'react'
import { Toaster } from 'sonner'
import { MotionProvider } from '@/components/motion/motion-provider'
import { getTool } from '@/modules/assistant/application/agent/tool-registry'
import '@/modules/assistant/flows/tools/commands/resume'
import '@/modules/assistant/flows/tools/commands/crud/create-resume'
import { createOfflineResumeFromSnapshot } from '@/modules/resume/adapters/indexeddb/mutations'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import { getOrderedOfflineResumeIds } from '@/modules/resume/adapters/indexeddb/library-index'
import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import { loadPreparation } from '@/modules/optimization/adapters/preparation/storage'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import ChangeLog from '@/pages/assistant/components/assistant-canvas/change-log'
import { useCanvasModel } from '@/pages/assistant/hooks/canvas/use-canvas-model'
import ConfirmCard from '@/pages/assistant/components/confirm-card'
import { useWriteConfirmBridge } from '@/pages/assistant/hooks/use-write-confirm-bridge'
import useAssistantStore from '@/modules/assistant/store'
import {
  applyResumeFieldToDocument,
  useResumeStore,
} from '@/modules/resume/store'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'
import useUserStore from '@/modules/identity/store'

const editor = useResumeStore.getState

function snapshot(content: string) {
  return mapSourceToPersistedSnapshot({
    templateBinding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
    self_evaluation: { content },
  })
}

async function createLocal(
  content: string,
  workInfo?: string,
  intent?: string,
) {
  const data = snapshot(content)

  if (workInfo) data.work_experience.items[0].workInfo = workInfo
  if (intent) data.job_intent.jobIntent = intent

  const operationId = crypto.randomUUID()

  const row = await createOfflineResumeFromSnapshot({
    operationId,
    resumeId: `local-${operationId}`,
    ownerId: null,
    mode: 'local',
    displayName: '本地测试',
    description: '',
    snapshot: data,
  })

  return row.resume_id
}

function abortNextWrite() {
  const put = IDBObjectStore.prototype.put

  IDBObjectStore.prototype.put = function (...args) {
    const request = put.apply(this, args)

    if (this.name === 'resumes') {
      IDBObjectStore.prototype.put = put
      this.transaction.abort()
    }

    return request
  }
}

let result: Promise<unknown>

function propose(resumeId: string, content: string) {
  const tool = getTool('update_current_resume_field')

  if (!tool) throw new Error('缺少简历修改工具')

  result = tool
    .execute(
      { sectionKey: 'self_evaluation', value: { content } },
      {
        target: {
          resumeId,
          conversationId: 'test',
          ownerId: useUserStore.getState().currentUser?.id ?? 'guest',
        },
      },
    )
    .catch((error: Error) => ({ error: error.message }))
}

async function showChangeLog() {
  const userId = useUserStore.getState().currentUser!.id
  const applied = await result

  useAssistantStore.setState({
    activeConversationId: 'test',
    runPhase: 'idle',
    pendingConfirm: null,
    messages: [
      {
        id: crypto.randomUUID(),
        conversationId: 'test',
        role: 'assistant',
        userId,
        createdAt: new Date().toISOString(),
        parts: [
          {
            type: 'tool-call',
            toolCallId: 'update',
            toolName: 'update_current_resume_field',
            args: { sectionKey: 'self_evaluation' },
            state: 'result',
            result: applied,
          },
        ],
      },
    ],
  })
}

const fixture = {
  snapshot,
  sync: async () => {
    const { planFieldEdits } =
      await import('@/modules/resume/domain/field-edits')

    const { syncAutomergeDocument } =
      await import('@/modules/resume/adapters/automerge/document/sync')

    return {
      syncAutomergeDocument: (
        id: string,
        changes: {
          locate: { path: string; entryId?: string }
          before: unknown
          after: unknown
        }[],
      ) =>
        syncAutomergeDocument(
          resolveTemplateBinding,
          id,
          planFieldEdits(
            changes.map(({ locate, before, after }) => ({
              path: locate.path,
              expectedEntryId: locate.entryId,
              before,
              after,
            })),
          ),
        ),
    }
  },
  history: () => import('@/modules/template/application/resume-history'),
  readHistory: () => import('@/modules/template/application/resume-history'),
  comments: () => import('@/modules/review/flows/sync/subscriptions'),
  apply: applyResumeFieldToDocument,
  showChangeLog,
  signOut: () => useUserStore.getState().setCurrentUser(null),
  switchBack: () => {
    const { currentUser, setCurrentUser } = useUserStore.getState()

    if (!currentUser) throw new Error('缺少测试账户')

    setCurrentUser({ ...currentUser, id: crypto.randomUUID() })
    setCurrentUser(currentUser)
  },
  editor,
  createLocal,
  async localRows() {
    const ids = await getOrderedOfflineResumeIds()
    const rows = await Promise.all(ids.map((id) => getOfflineResumeById(id)))

    return rows.filter((row) => row !== undefined)
  },
  abortNextWrite,
  propose,
  proposeCreate: () => {
    const tool = getTool('create_resume')

    if (!tool) throw new Error('缺少简历创建工具')

    result = tool
      .execute({
        display_name: '创建验收',
        sections: {
          self_evaluation: { content: '测试内容' },
        },
      })
      .catch((error: Error) => ({ error: error.message }))
  },
  result: () => result,
  read: async (id: string) =>
    (await getOfflineResumeById(id))?.data.self_evaluation?.content,
  evidence: async (id: string) =>
    (await loadPreparation(id, useUserStore.getState().currentUser?.id ?? null))
      .evidence,
}

declare global {
  interface Window {
    assistant: typeof fixture
  }
}

function Assistant() {
  const model = useCanvasModel()

  useWriteConfirmBridge()

  useEffect(() => {
    getCurrentUser().then((user) => {
      useUserStore.getState().setCurrentUser(user)
      window.assistant = fixture
    })
  }, [])

  return model.hasWrites ? <ChangeLog model={model} /> : <ConfirmCard />
}

createRoot(document.getElementById('assistant-root')!).render(
  <MotionProvider>
    <Assistant />
    <Toaster />
  </MotionProvider>,
)
