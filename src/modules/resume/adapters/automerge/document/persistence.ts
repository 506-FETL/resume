import type { ResumeDocumentWrite } from '../../../contracts/save'
import type { AutomergeUrl, DocHandle, Repo } from '@automerge/automerge-repo'
import type { DocumentInitializationSource } from '../shared'
import { saveResumeDocument } from '@/modules/resume/adapters/supabase/document'
import type { AutomergeResumeDocument } from './schema'
import type { AutomergeSnapshotRow } from './read-snapshot'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/snapshot'
import { next as Automerge } from '@automerge/automerge'
import { parseAutomergeUrl } from '@automerge/automerge-repo'
import supabase from '@/lib/transport/supabase/client'
import { RESUME_PERSISTED_SELECTOR } from '@/modules/resume/contracts/persisted-fields'
import { ensureCloudResumeTemplateBinding } from '@/modules/template/adapters/supabase/template-binding'
import {
  CollaborationDocumentLoadError,
  decodeDocumentData,
  encodeBytesToBase64,
} from '../shared'
import { readAutomergeSnapshot } from './read-snapshot'

export type { AutomergeSnapshotRow } from './read-snapshot'

export class AutomergeDocumentPersistence {
  private readonly resumeId: string
  private readonly userId: string
  private readonly canPersistToSupabase: boolean
  private savedHeads: string[] | null = null

  constructor(
    resumeId: string,
    userId: string,
    source: DocumentInitializationSource,
  ) {
    this.resumeId = resumeId
    this.userId = userId
    this.canPersistToSupabase = source.kind === 'owner'
  }

  canPersist() {
    return this.canPersistToSupabase
  }

  async loadPersistedHandle(
    repo: Repo,
    prefetchedSnapshot?: AutomergeSnapshotRow | null,
  ): Promise<DocHandle<AutomergeResumeDocument> | null> {
    const snapshot =
      prefetchedSnapshot === undefined
        ? await this.fetchSnapshotRow()
        : prefetchedSnapshot

    if (!snapshot) {
      return null
    }

    if (
      snapshot.document_data === null ||
      snapshot.document_data === undefined
    ) {
      return null
    }

    let bytes: Uint8Array

    try {
      const decoded = decodeDocumentData(snapshot.document_data)

      if (!decoded?.length) {
        throw new Error('持久化简历文档内容为空或格式无效')
      }

      bytes = decoded
    } catch (error) {
      throw new Error('持久化简历文档解码失败', { cause: error })
    }

    try {
      const handle = repo.import<AutomergeResumeDocument>(bytes)

      await handle.whenReady()
      this.savedHeads = Automerge.getHeads(handle.doc())

      return handle
    } catch (error) {
      throw new Error('持久化简历文档导入失败', { cause: error })
    }
  }

  async importCollaborationHandle(
    repo: Repo,
    documentUrl: string,
    documentData: string,
  ): Promise<DocHandle<AutomergeResumeDocument>> {
    try {
      const { documentId } = parseAutomergeUrl(documentUrl as AutomergeUrl)
      const bytes = decodeDocumentData(documentData)

      if (!bytes?.length) {
        throw new Error('共享快照为空')
      }

      const handle = repo.import<AutomergeResumeDocument>(bytes, {
        docId: documentId,
      })

      await handle.whenReady()

      const doc = handle.doc()

      if (!doc || doc._metadata?.resumeId !== this.resumeId) {
        throw new Error('共享快照与简历身份不匹配')
      }

      return handle
    } catch (error) {
      throw new CollaborationDocumentLoadError('共享简历文档无效', {
        cause: error,
      })
    }
  }

  async loadResumeConfig(options?: {
    templateOnly: boolean
  }): Promise<Partial<PersistedResumeSnapshot>> {
    const { data, error } = await supabase
      .from('resume_config')
      .select(
        options?.templateOnly ? 'template_binding' : RESUME_PERSISTED_SELECTOR,
      )
      .eq('resume_id', this.resumeId)
      .eq('user_id', this.userId)
      .maybeSingle()

    if (error) {
      throw new Error('读取所有者简历配置失败', { cause: error })
    }

    if (!data) {
      throw new Error('所有者简历配置不存在，无法初始化文档')
    }

    const { template_binding, ...snapshot } = data as unknown as Record<
      string,
      unknown
    >

    const templateBinding = await ensureCloudResumeTemplateBinding(
      this.resumeId,
      this.userId,
      template_binding,
    )

    return { ...snapshot, templateBinding } as Partial<PersistedResumeSnapshot>
  }

  async saveHandle(
    handle: DocHandle<AutomergeResumeDocument>,
    write: ResumeDocumentWrite,
    snapshot?: AutomergeResumeDocument,
  ) {
    const doc = snapshot ?? handle.doc()

    if (!this.canPersistToSupabase || !doc)
      throw new Error('当前简历文档不可保存')

    const heads = Automerge.getHeads(doc)

    const record = await saveResumeDocument(
      this.resumeId,
      this.userId,
      {
        document_data: encodeBytesToBase64(Automerge.save(doc)),
        heads,
        document_version: doc._metadata?.version ?? 1,
        metadata: doc._metadata ? { docMetadata: doc._metadata } : {},
      },
      this.savedHeads,
      write,
    )

    // 同一文档排队的快照以刚确认的版本为基线，失败不推进。
    this.savedHeads = heads

    return record
  }

  async fetchSnapshotRow(): Promise<AutomergeSnapshotRow | null> {
    return readAutomergeSnapshot(this.resumeId, this.userId)
  }
}

if (import.meta.hot) {
  import.meta.hot.accept(() => {
    import.meta.hot?.invalidate('[AutomergeDocumentPersistence] changed')
  })
}
