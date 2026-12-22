import type { DocHandle, Repo } from '@automerge/automerge-repo'
import type {
  CollaborationCallbacks,
  DocumentInitializationSource,
  DocumentSaveResult,
} from '../shared'
import type { AutomergeResumeDocument, ChangeFn } from './schema'
import type { AutomergeSnapshotRow } from './persistence'
import type { ResumeDocumentWrite } from '../../../contracts/save'
import type { WriteOp } from '@/modules/resume/adapters/automerge/document/operations/write-plan'
import type {
  PersistedResumeSnapshot,
  ResumeTemplateBinding,
} from '@/modules/resume/contracts/snapshot'
import { next as Automerge } from '@automerge/automerge'
import { applyWriteOpsDefault } from '@/modules/resume/adapters/automerge/document/operations/apply-write-ops'
import { readResumeListTemplateBinding } from '@/modules/template/domain/binding'
import { CollaborationSessionManager } from '@/modules/collaboration/adapters/automerge/session-manager'
import { getAutomergeRepo } from '../repo'
import { createResumeDocument, touchDocumentMetadata } from './factory'
import { AutomergeDocumentPersistence } from './persistence'

interface DocumentManagerOptions {
  source?: DocumentInitializationSource
}

export class DocumentManager {
  private readonly resumeId: string
  private readonly userId: string
  private readonly persistence: AutomergeDocumentPersistence
  private readonly source: DocumentInitializationSource
  private handle: DocHandle<AutomergeResumeDocument> | null = null
  private repo: Repo | null = null
  private collaboration: CollaborationSessionManager | null = null
  private saveListeners = new Set<(result: DocumentSaveResult) => void>()
  private saveStartListeners = new Set<() => void>()

  constructor(
    resumeId: string,
    userId: string,
    options: DocumentManagerOptions = {},
  ) {
    this.resumeId = resumeId
    this.userId = userId
    this.source = options.source ?? { kind: 'owner' }

    this.persistence = new AutomergeDocumentPersistence(
      resumeId,
      userId,
      this.source,
    )
  }

  readPersistedSnapshot() {
    return this.persistence.fetchSnapshotRow()
  }

  cloneDocument(doc: AutomergeResumeDocument) {
    return Automerge.clone(doc)
  }

  applyWriteOps(doc: AutomergeResumeDocument, ops: WriteOp[]) {
    applyWriteOpsDefault(doc, ops)
  }

  async initialize(
    prefetchedSnapshot?: AutomergeSnapshotRow | null,
    onTemplateBindingReady?: (binding: ResumeTemplateBinding) => void,
    createdSnapshot?: Partial<PersistedResumeSnapshot>,
  ) {
    if (this.handle) {
      return this.handle
    }

    const repo = getAutomergeRepo(this.resumeId)

    this.repo = repo
    this.collaboration ??= this.createCollaborationSession(repo)

    if (this.source.kind === 'collaboration') {
      const handle = await this.persistence.importCollaborationHandle(
        repo,
        this.source.documentUrl,
        this.source.documentData,
      )

      const binding = readResumeListTemplateBinding(
        handle.doc()?.templateBinding,
      )

      if (binding) onTemplateBindingReady?.(binding)

      return this.attachHandle(handle)
    }

    const existingHandle = await this.persistence.loadPersistedHandle(
      repo,
      prefetchedSnapshot,
    )

    if (existingHandle) {
      const doc = existingHandle.doc()
      let binding = readResumeListTemplateBinding(doc?.templateBinding)
      const needsBinding = !binding

      if (!binding) {
        const storedBinding = readResumeListTemplateBinding(
          (doc as unknown as Record<string, unknown>)?.template_binding,
        )

        const recoveredBinding =
          storedBinding ??
          (await this.persistence.loadResumeConfig({ templateOnly: true }))
            .templateBinding

        if (!recoveredBinding) throw new Error('简历模板尚未完成初始化，请重试')

        binding = recoveredBinding

        existingHandle.change((current) => {
          if (!readResumeListTemplateBinding(current.templateBinding))
            current.templateBinding = {
              ...(readResumeListTemplateBinding(
                (current as unknown as Record<string, unknown>)
                  .template_binding,
              ) ?? recoveredBinding),
            }
        })
      }

      onTemplateBindingReady?.(binding)

      if (needsBinding)
        await this.saveToSupabase(existingHandle, { config: {} })

      return this.attachHandle(existingHandle)
    }

    const seedData =
      createdSnapshot ?? (await this.persistence.loadResumeConfig())

    const handle = await createResumeDocument({
      repo,
      resumeId: this.resumeId,
      userId: this.userId,
      seedData,
    })

    const binding = readResumeListTemplateBinding(handle.doc()?.templateBinding)

    if (binding) onTemplateBindingReady?.(binding)

    if (this.persistence.canPersist()) {
      await this.saveToSupabase(handle, { config: {} })
    }

    return this.attachHandle(handle)
  }

  canPersist() {
    return this.persistence.canPersist()
  }

  async saveToSupabase(
    handle: DocHandle<AutomergeResumeDocument>,
    write: ResumeDocumentWrite,
    snapshot?: AutomergeResumeDocument,
  ) {
    this.notifySaveStart()

    try {
      const record = await this.persistence.saveHandle(handle, write, snapshot)

      this.notifySaveListeners({ success: true })

      return record
    } catch (error) {
      this.notifySaveListeners({ success: false, error })

      throw normalizeSaveError(error)
    }
  }

  async enableCollaboration(
    sessionId: string,
    callbacks: CollaborationCallbacks = {},
  ) {
    if (!this.repo) {
      throw new Error('Automerge repo 尚未初始化')
    }

    this.collaboration ??= this.createCollaborationSession(this.repo)

    return this.collaboration.enable(sessionId, callbacks)
  }

  disableCollaboration(expectedActivationId?: number) {
    return this.collaboration?.disable(expectedActivationId) ?? true
  }

  getCollaborationChannelName(): string | null {
    return this.collaboration?.getChannelName() ?? null
  }

  getCollaborationSessionId(): string | null {
    return this.collaboration?.getSessionId() ?? null
  }

  async broadcastCollaborationEvent(
    type: string,
    data: Record<string, unknown> = {},
  ) {
    if (!this.collaboration) {
      throw new Error('协作连接尚未建立')
    }

    return this.collaboration.broadcastControlMessage(type, data)
  }

  onSaveResult(listener: (result: DocumentSaveResult) => void): () => void {
    this.saveListeners.add(listener)

    return () => {
      this.saveListeners.delete(listener)
    }
  }

  onSaveStart(listener: () => void): () => void {
    this.saveStartListeners.add(listener)

    return () => {
      this.saveStartListeners.delete(listener)
    }
  }

  getHandle(): DocHandle<AutomergeResumeDocument> | null {
    return this.handle
  }

  getDocumentUrl(): string | null {
    return this.handle?.url ?? null
  }

  getDocumentId(): string | null {
    return this.handle?.documentId ?? null
  }

  getDoc(): AutomergeResumeDocument | null {
    return this.handle?.doc() ?? null
  }

  change(changeFn: ChangeFn<AutomergeResumeDocument>) {
    if (!this.handle) {
      return
    }

    this.handle.change((doc) => {
      changeFn(doc)

      touchDocumentMetadata(doc, {
        resumeId: this.resumeId,
        userId: this.userId,
      })
    })
  }

  destroy() {
    this.saveListeners.clear()
    this.saveStartListeners.clear()
    this.collaboration?.disable()
    this.collaboration = null
    this.repo = null
    this.handle = null
  }

  private createCollaborationSession(repo: Repo) {
    return new CollaborationSessionManager({
      resumeId: this.resumeId,
      repo,
      getHandle: () => this.handle,
    })
  }

  private attachHandle(handle: DocHandle<AutomergeResumeDocument>) {
    this.handle = handle
    this.collaboration?.syncHandle(handle)

    return handle
  }

  private notifySaveListeners(result: DocumentSaveResult) {
    this.saveListeners.forEach((listener) => {
      try {
        listener(result)
      } catch (error) {
        console.warn('[DocumentManager] save listener threw:', error)
      }
    })
  }

  private notifySaveStart() {
    this.saveStartListeners.forEach((listener) => {
      try {
        listener()
      } catch (error) {
        console.warn('[DocumentManager] save start listener threw:', error)
      }
    })
  }
}

function normalizeSaveError(error: unknown) {
  return error instanceof Error ? error : new Error('Automerge 文档保存失败')
}
