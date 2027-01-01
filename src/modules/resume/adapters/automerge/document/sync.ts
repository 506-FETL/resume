import type { AutomergeResumeDocument } from './schema'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { FieldEditPlan } from '../../../domain/field-edits'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { readOwnedResumeRow } from '@/modules/resume/adapters/supabase/read-owned-row'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import { mapSourceToPersistedSnapshot } from '../../../domain/snapshot'
import { RESUME_PERSISTED_SELECTOR } from '../../../contracts/persisted-fields'
import { accountIdentity } from '@/modules/identity/store/account'
import { setLeaf } from '@/modules/resume/application/document/set-leaf'
import {
  saveResumeDocument,
  type CommitDocument,
} from '../../supabase/document'
import { next as Automerge } from '@automerge/automerge'
import {
  readAutomergeSnapshot,
  type AutomergeSnapshotRow,
} from './read-snapshot'
import { touchDocumentMetadata } from './factory'
import { decodeDocumentData, encodeBytesToBase64 } from '../shared/utils'

export type ResumeDocumentSnapshot = PersistedResumeSnapshot

export async function syncAutomergeDocument(
  resumeId: string,
  { keys, pending }: FieldEditPlan,
  commit?: CommitDocument,
) {
  const { userId } = accountIdentity.getState()

  if (!userId) throw new Error('用户未登录')

  const [stored, selected] = await Promise.all([
    readAutomergeSnapshot(resumeId, userId),
    readOwnedResumeRow(
      resumeId,
      userId,
      ['updated_at', 'template_binding', ...keys].join(','),
    ),
  ])

  // 尚未打开过的简历需要从完整配置生成第一份文档，首次写入与本次修改一起提交。
  const row = stored
    ? selected
    : await readOwnedResumeRow(
        resumeId,
        userId,
        'updated_at,' + RESUME_PERSISTED_SELECTOR,
      )

  if (row.updated_at !== null && typeof row.updated_at !== 'string')
    throw new Error('未取得简历的更新记录，请重新加载')

  function edits(source: object) {
    const patch = Object.fromEntries(
      keys.map((key) => [
        key,
        normalizeResumeSection(key, (source as Record<string, unknown>)[key]),
      ]),
    )

    const changes = pending(patch)

    for (const { path, after } of changes) setLeaf(patch, path, after)

    return { patch, changed: changes.length > 0 }
  }

  const { patch, changed } = edits(row)
  const base = loadDocument(stored, resumeId, userId)

  try {
    // 按相同的条目身份和原文分别修改配置与文档，保留各自的其他字段。
    const update = stored ? edits(base) : { patch, changed }

    if (!changed && !update.changed) return { patch }

    const { document, expectedHeads } = prepareWrite(
      base,
      resumeId,
      userId,
      (doc) => {
        if (!stored) Object.assign(doc, mapSourceToPersistedSnapshot(row))
        else if (!doc.templateBinding)
          doc.templateBinding = resolveResumeTemplateBinding(
            row.template_binding,
          )
        if (update.changed) Object.assign(doc, update.patch)
      },
    )

    const { progress } = await saveResumeDocument(
      resumeId,
      userId,
      document,
      expectedHeads,
      { config: patch, commit, expectedUpdatedAt: row.updated_at },
    )

    return { patch, progress }
  } finally {
    Automerge.free(base)
  }
}

// 只在内存中编辑，不打开或切换编辑器正在使用的仓库。
function loadDocument(
  row: AutomergeSnapshotRow | null,
  resumeId: string,
  userId: string,
) {
  if (!row) return Automerge.init<AutomergeResumeDocument>()

  const bytes = decodeDocumentData(row.document_data)

  if (!bytes?.length) throw new Error('暂时无法读取当前协作文档，请刷新后再试')

  const doc = Automerge.load<AutomergeResumeDocument>(bytes)

  if (
    (doc._metadata?.resumeId && doc._metadata.resumeId !== resumeId) ||
    (doc._metadata?.userId && doc._metadata.userId !== userId)
  ) {
    Automerge.free(doc)

    throw new Error('协作文档与当前简历不符，请刷新后核对')
  }

  return doc
}

function prepareWrite(
  base: AutomergeResumeDocument,
  resumeId: string,
  userId: string,
  change: (doc: AutomergeResumeDocument) => void,
) {
  const heads = Automerge.getHeads(base)

  const next = Automerge.change(base, (doc) => {
    change(doc)
    touchDocumentMetadata(doc, { resumeId, userId })
  })

  return {
    expectedHeads: heads.length ? heads : null,
    document: {
      document_data: encodeBytesToBase64(Automerge.save(next)),
      heads: Automerge.getHeads(next),
      document_version: next._metadata.version,
      metadata: { docMetadata: { ...next._metadata } },
    },
  }
}

export async function prepareRestoreDocument(
  resumeId: string,
  userId: string,
  snapshot: ResumeDocumentSnapshot,
) {
  const row = await readAutomergeSnapshot(resumeId, userId)
  const base = loadDocument(row, resumeId, userId)

  try {
    const payload = mapSourceToPersistedSnapshot(snapshot)

    return {
      snapshot: payload,
      ...prepareWrite(base, resumeId, userId, (doc) =>
        Object.assign(doc, payload),
      ),
    }
  } finally {
    Automerge.free(base)
  }
}
