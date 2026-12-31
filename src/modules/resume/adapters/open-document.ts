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
import {
  prepareCloudDocument,
  projectOpenedDocument,
  type CloudAppearance,
} from '@/modules/resume/application/open-document'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'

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

  if (!record) throw new Error('离线简历不存在')

  return {
    snapshot: mapSourceToPersistedSnapshot(record.data),
    displayName: record.display_name,
    parentResumeId: record.parent_resume_id ?? null,
    updatedAt: record.updated_at,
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
  readAppearance,
  assertCurrent,
  preloadTemplate,
  attach,
  save,
}: {
  id: string
  owner: string
  source: DocumentSource
  readAppearance: (resumeId: string) => Promise<CloudAppearance>
  assertCurrent: () => void
  preloadTemplate: (binding: ResumeTemplateBinding) => void
  attach: (
    editor: OpenedDocument,
    projection: ReturnType<typeof projectOpenedDocument>,
  ) => void
  save: () => Promise<void>
}) {
  const prepared = await prepareCloudDocument({
    source: source.kind,
    readAppearance: () => readAppearance(id),
    readPersisted: () => readAutomergeSnapshot(id, owner),
    loadEditor: loadDocumentManager,
  })

  assertCurrent()

  const manager = new prepared.editor.DocumentManager(id, owner, source)

  try {
    const start = performance.now()

    const handle = await manager.initialize(prepared.saved, preloadTemplate)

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

    attach({ manager, handle }, view)

    if (view.requiresSave) {
      await save()
      assertCurrent()
    }
  } catch (error) {
    manager.destroy()

    throw error
  }
}
