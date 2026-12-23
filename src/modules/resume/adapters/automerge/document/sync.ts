import type { AutomergeResumeDocument } from './schema'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import get from 'lodash/get'
import toPath from 'lodash/toPath'
import isEqual from 'lodash/isEqual'
import {
  readResumeListTemplateBinding,
  resolveResumeTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { readOwnedResumeRow } from '@/modules/resume/adapters/supabase/read-owned-row'
import {
  normalizeResumeFormData,
  normalizeResumeSection,
} from '@/modules/resume/contracts/schema/normalize'
import {
  applyResumeEntryIdPatches,
  collectMissingResumeEntryIdPatches,
} from '@/modules/resume/contracts/schema/entry-id'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { setLeaf } from '@/modules/resume/application/document/set-leaf'
import { DocumentManager } from './manager'
import { next as Automerge } from '@automerge/automerge'
import { readAutomergeSnapshot } from './read-snapshot'
import { touchDocumentMetadata } from './factory'
import { decodeDocumentData, encodeBytesToBase64 } from '../shared/utils'

export type ResumeDocumentSnapshot = PersistedResumeSnapshot

interface FieldChange {
  locate: { path: string }
  before: unknown
  after: unknown
  fixed: boolean
  expectedEntryId?: string
}

export async function syncAutomergeDocument(
  resumeId: string,
  updates: FieldChange[],
) {
  const suggestions = updates.filter(
    (suggestion) => suggestion.locate.path && !suggestion.fixed,
  )

  if (!suggestions.length) throw new Error('没有可应用的修复建议')

  const sections = [
    ...new Set(suggestions.map((item) => toPath(item.locate.path)[0])),
  ]

  const keys = FORM_DATA_KEYS.filter((key) => sections.includes(key))

  if (keys.length !== sections.length) throw new Error('建议指向的简历栏目无效')

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录')

  const manager = new DocumentManager(resumeId, user.id)

  try {
    const readSections = () =>
      readOwnedResumeRow(
        resumeId,
        user.id,
        ['updated_at', 'template_binding', ...keys].join(','),
      )

    const [handle, initialRow] = await Promise.all([
      manager.initialize(),
      readSections(),
    ])

    // 初始化旧文档可能补写模板并改变 updated_at。
    const row = !readResumeListTemplateBinding(initialRow.template_binding)
      ? await readSections()
      : initialRow

    if (row.updated_at !== null && typeof row.updated_at !== 'string')
      throw new Error('未取得简历的更新记录，请重新加载')

    const doc = handle.doc()

    if (!doc) throw new Error('未取得简历正文')

    const patch = Object.fromEntries(
      keys.map((key) => [key, normalizeResumeSection(key, row[key])]),
    )

    const configChanges = pendingSuggestionChanges(patch, suggestions)

    const documentSections = Object.fromEntries(
      keys.map((key) => [key, normalizeResumeSection(key, doc[key])]),
    )

    const documentChanges = pendingSuggestionChanges(
      documentSections,
      suggestions,
    )

    if (documentChanges.length) {
      // 旧条目的身份取决于原文，字段修改前先固定，新增条目再按新内容补齐。
      const originalIds = collectMissingResumeEntryIdPatches(
        doc,
        normalizeResumeFormData(doc),
      )

      manager.change((next) => {
        applyResumeEntryIdPatches(next, originalIds)

        for (const suggestion of documentChanges)
          setLeaf(next, toPath(suggestion.locate.path), suggestion.after)

        const normalized = normalizeResumeFormData(next)

        applyResumeEntryIdPatches(
          next,
          collectMissingResumeEntryIdPatches(next, normalized),
        )
      })
    }

    if (documentChanges.length || configChanges.length) {
      for (const suggestion of configChanges)
        setLeaf(patch, toPath(suggestion.locate.path), suggestion.after)

      for (const key of keys)
        patch[key] = normalizeResumeSection(key, patch[key])

      await manager.saveToSupabase(handle, {
        config: patch,
        expectedUpdatedAt: row.updated_at,
      })
    }

    return patch
  } finally {
    manager.destroy()
  }
}

function pendingSuggestionChanges(source: object, suggestions: FieldChange[]) {
  return suggestions.filter(({ locate, before, after, expectedEntryId }) => {
    const path = toPath(locate.path)

    if (expectedEntryId) {
      const entry = get(source, path.slice(0, -1))

      if (entry?.entryId !== expectedEntryId || entry.hidden)
        throw new Error('经历已变化，请刷新简历后再试')
    }

    const current = get(source, path) ?? null

    if (isEqual(current, after)) return false
    if (!isEqual(current, before))
      throw new Error('要修改的字段已发生变化，请重新检测后再应用')

    return true
  })
}

// 在独立内存中生成候选文档，避免恢复事务失败之前就写入首次文档或传播协作修改。
export async function prepareRestoreDocument(
  resumeId: string,
  userId: string,
  snapshot: ResumeDocumentSnapshot,
) {
  const row = await readAutomergeSnapshot(resumeId, userId)
  const bytes = row && decodeDocumentData(row.document_data)

  if (row && !bytes?.length)
    throw new Error('暂时无法读取当前协作文档，请刷新后再试')

  const base = bytes
    ? Automerge.load<AutomergeResumeDocument>(bytes)
    : Automerge.init<AutomergeResumeDocument>()

  try {
    if (
      (base._metadata?.resumeId && base._metadata.resumeId !== resumeId) ||
      (base._metadata?.userId && base._metadata.userId !== userId)
    )
      throw new Error('协作文档与当前简历不符，请刷新后核对')

    const expectedHeads = bytes ? Automerge.getHeads(base) : null
    const payload = pickResumePayload(snapshot)

    const next = Automerge.change(base, (doc) => {
      applySnapshotToDocument(doc, payload)
      touchDocumentMetadata(doc, { resumeId, userId })
    })

    return {
      snapshot: payload,
      expectedHeads,
      document: {
        document_data: encodeBytesToBase64(Automerge.save(next)),
        heads: Automerge.getHeads(next),
        document_version: next._metadata.version,
        metadata: { docMetadata: { ...next._metadata } },
      },
    }
  } finally {
    Automerge.free(base)
  }
}

function applySnapshotToDocument(
  doc: AutomergeResumeDocument,
  payload: ResumeDocumentSnapshot,
) {
  doc.basics = payload.basics as AutomergeResumeDocument['basics']
  doc.job_intent = payload.job_intent as AutomergeResumeDocument['job_intent']

  doc.application_info =
    payload.application_info as AutomergeResumeDocument['application_info']

  doc.edu_background =
    payload.edu_background as AutomergeResumeDocument['edu_background']

  doc.work_experience =
    payload.work_experience as AutomergeResumeDocument['work_experience']

  doc.internship_experience =
    payload.internship_experience as AutomergeResumeDocument['internship_experience']

  doc.campus_experience =
    payload.campus_experience as AutomergeResumeDocument['campus_experience']

  doc.project_experience =
    payload.project_experience as AutomergeResumeDocument['project_experience']

  doc.skill_specialty =
    payload.skill_specialty as AutomergeResumeDocument['skill_specialty']

  doc.honors_certificates =
    payload.honors_certificates as AutomergeResumeDocument['honors_certificates']

  doc.self_evaluation =
    payload.self_evaluation as AutomergeResumeDocument['self_evaluation']

  doc.hobbies = payload.hobbies as AutomergeResumeDocument['hobbies']
  doc.order = [...payload.order] as AutomergeResumeDocument['order']

  doc.visibility = {
    ...payload.visibility,
  } as AutomergeResumeDocument['visibility']

  doc.type = payload.type as AutomergeResumeDocument['type']

  doc.templateBinding =
    payload.templateBinding as AutomergeResumeDocument['templateBinding']

  doc.spacing = { ...payload.spacing } as AutomergeResumeDocument['spacing']
  doc.font = { ...payload.font } as AutomergeResumeDocument['font']
  doc.theme = { ...payload.theme } as AutomergeResumeDocument['theme']
}

function pickResumePayload(
  source: ResumeDocumentSnapshot,
): ResumeDocumentSnapshot {
  return {
    ...source,
    ...normalizeResumeFormData(source),
    templateBinding: resolveResumeTemplateBinding(source.templateBinding),
  }
}
