import type { AutomergeResumeDocument } from '@/modules/resume/adapters/automerge/document/schema'
import type { DocumentInitializationSource } from '@/modules/resume/adapters/automerge/shared/types'
import type { DocumentManager } from '@/modules/resume/adapters/automerge/document/manager'
import { loadDocumentManager } from '@/modules/resume/adapters/automerge/document-loader'
import { readAutomergeSnapshot } from '@/modules/resume/adapters/automerge/document/read-snapshot'
import { CollaborationDocumentLoadError } from '@/modules/resume/adapters/automerge/shared/types'
import { getOfflineResumeById } from '@/modules/resume/adapters/indexeddb/queries'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { applyResumeEntryIdPatches } from '@/modules/resume/contracts/schema/entry-id'
import type {
  ResumeTemplateBinding,
  ResolveTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import { takeCreatedResumeInitialization } from './automerge/initialization'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { accountIdentity } from '@/modules/identity/adapters/account'
import {
  prepareCloudDocument,
  projectOpenedDocument,
  type CloudAppearance,
} from '@/modules/resume/application/open-document'
import {
  mapSourceToPersistedSnapshot,
  hasPersistedAppearance,
} from '@/modules/resume/domain/snapshot'

export type WorkingDocument = AutomergeResumeDocument

export type DocumentSource = DocumentInitializationSource

export function assertDocumentSource(id: string, source: DocumentSource) {
  if (source.kind === 'collaboration' && isOfflineResumeId(id))
    throw new CollaborationDocumentLoadError('离线简历不支持实时协作')
}

export async function readOfflineDocument(
  resolveBinding: ResolveTemplateBinding,
  id: string,
) {
  const record = await getOfflineResumeById(resolveBinding, id)

  if (!record) return

  const data = record.data ?? {}

  return {
    snapshot: mapSourceToPersistedSnapshot(data),
    displayName: record.display_name,
    parentResumeId: record.parent_resume_id ?? null,
    updatedAt: record.updated_at,
    hasPersistedAppearance: hasPersistedAppearance(data),
  }
}

export async function watchDocumentOwner(assertCurrent: () => void) {
  const user = await getCurrentUser()

  assertCurrent()

  if (!user) throw new Error('用户未登录')

  let changed = false

  const stop = accountIdentity.subscribe((current, previous) => {
    if (current.userId !== previous.userId) changed = true
  })

  return {
    id: user.id,
    isCurrent: () => !changed && accountIdentity.getState().userId === user.id,
    stop,
  }
}

export interface OpenedDocument {
  manager: DocumentManager
  handle: Awaited<ReturnType<DocumentManager['initialize']>>
}

export async function openCloudDocument({
  id,
  owner,
  source,
  resolveBinding,
  readAppearance,
  assertCurrent,
  preloadTemplate,
  attach,
  save,
}: {
  id: string
  owner: string
  source: DocumentSource
  resolveBinding: ResolveTemplateBinding
  readAppearance: (resumeId: string) => Promise<CloudAppearance>
  assertCurrent: () => void
  preloadTemplate: (binding: ResumeTemplateBinding) => void
  attach: (
    editor: OpenedDocument,
    projection: ReturnType<typeof projectOpenedDocument>,
  ) => void
  save: () => Promise<void>
}) {
  assertCurrent()

  const prepared = await prepareCloudDocument({
    source: source.kind,
    assertCurrent,
    readAppearance: () => readAppearance(id),
    readPersisted: () => readAutomergeSnapshot(id, owner),
    takeCreation: () => takeCreatedResumeInitialization(id, owner),
    loadEditor: loadDocumentManager,
  })

  assertCurrent()

  const manager = new prepared.editor.DocumentManager(id, owner, {
    source,
    resolveBinding,
  })

  try {
    const start = performance.now()

    const handle = await manager.initialize(
      prepared.saved,
      preloadTemplate,
      prepared.initial,
    )

    // 同步导入大快照占用一帧后让出主线程，再迁移旧条目。
    if (prepared.saved && performance.now() - start >= 16)
      await new Promise<void>((resolve) => setTimeout(resolve, 0))

    assertCurrent()

    const view = projectOpenedDocument(
      prepared.appearance,
      () => handle.doc(),
      (patches) =>
        manager.change((doc) => applyResumeEntryIdPatches(doc, patches)),
    )

    assertCurrent()
    attach({ manager, handle }, view)

    if (view.requiresSave) {
      await save()
      assertCurrent()
    }

    return {
      snapshot: view.snapshot,
      hasPersistedAppearance: view.hasPersistedAppearance,
      cloudAppearanceStatus: view.cloudAppearanceStatus,
      mode: 'online' as const,
    }
  } catch (error) {
    manager.destroy()

    throw error
  }
}
