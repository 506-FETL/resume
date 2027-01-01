import type { ContentEvidence } from '../domain/preparation/types'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { VariantMetadata } from '@/modules/resume/contracts/schema/variant/types'
import type { PreparationRecord } from '../domain/preparation/types'
import { getVariantFieldMapping } from '@/modules/resume/contracts/schema/variant/fields'

export interface EvidenceField {
  path: string
  text: string
}

interface EvidencePorts {
  toText: (html: string) => string
  updatePreparation: (
    resumeId: string,
    ownerId: string | null,
    update: (record: PreparationRecord) => PreparationRecord,
  ) => Promise<void>
  onFailure: (message: string) => void
}

export function createEvidenceRecorder({
  toText: resumeHtmlToText,
  updatePreparation,
  onFailure,
}: EvidencePorts) {
  const plainText = (value: string) => resumeHtmlToText(value).trim()

  /** 用条目身份而非数组位置定位，重排不能把核实记录套到另一条经历。 */
  function sectionFields(
    value: unknown,
    path = '',
    includeHidden = false,
  ): EvidenceField[] {
    if (typeof value === 'string') {
      const text = plainText(value)

      // 表单的空值选项不会打印，不能把它当作示例正文或待核实的事实。
      if (
        text === '不填' &&
        /\/(gender|workYears|maritalStatus|politicalStatus|degree|dateEntry)$/.test(
          path,
        )
      )
        return []

      return text ? [{ path, text }] : []
    }
    if (!value || typeof value !== 'object') return []
    if (Array.isArray(value)) {
      return value.flatMap((item, index) => {
        if (
          !includeHidden &&
          item &&
          typeof item === 'object' &&
          item.hidden === true
        )
          return []

        const key =
          item && typeof item === 'object' && 'entryId' in item
            ? `@${item.entryId}`
            : String(index)

        return sectionFields(item, `${path}/${key}`, includeHidden)
      })
    }

    return Object.entries(value).flatMap(([key, child]) =>
      ['entryId', 'hidden', 'photo', 'displayType'].includes(key)
        ? []
        : sectionFields(child, `${path}/${key}`, includeHidden),
    )
  }

  function collectSectionEvidence(
    section: ORDERType,
    value: unknown,
    kind: ContentEvidence['kind'],
    before?: unknown,
  ): ContentEvidence[] {
    const previous = new Map(
      sectionFields(before, '', true).map((field) => [field.path, field.text]),
    )

    return sectionFields(value, '', true)
      .filter(
        (field) =>
          kind === 'example' || previous.get(field.path) !== field.text,
      )
      .map((field) => ({
        id: `${kind}:${section}:${encodeURIComponent(field.path)}`,
        kind,
        section,
        text: field.text,
      }))
  }

  function evidencePath(evidence: ContentEvidence) {
    const prefix = `${evidence.kind}:${evidence.section}:`

    if (!evidence.id.startsWith(prefix)) return null

    try {
      return decodeURIComponent(evidence.id.slice(prefix.length))
    } catch {
      return null
    }
  }

  // 表单按模块替换引用；同一模块的改写记录与无关字段更新复用解析结果。
  const derivedFieldsCache = new WeakMap<object, EvidenceField[]>()

  function derivedEvidence(
    metadata: VariantMetadata | null | undefined,
    content: Partial<ResumeSchema>,
  ): ContentEvidence[] {
    if (!metadata?.changes) return []

    return metadata.changes.flatMap((change) => {
      if (!(change.section in content)) return []

      const section = content[change.section]

      if (!section) return []

      let fields = derivedFieldsCache.get(section)

      if (!fields) {
        fields = sectionFields(section, '', true)
        derivedFieldsCache.set(section, fields)
      }

      const fieldName =
        getVariantFieldMapping(change.section, change.fieldPath)
          ?.snapshotField ?? change.fieldPath.split('.').at(-1)

      const field = fields.find((candidate) => {
        const matchesItem =
          change.itemId === 'whole' ||
          candidate.path.includes(`/@${change.itemId}/`)

        return matchesItem && candidate.path.endsWith(`/${fieldName}`)
      })

      if (!field) return []

      const text = plainText(change.after)

      if (!text) return []

      return [
        {
          id: `ai:${change.section}:${encodeURIComponent(field.path)}`,
          kind: 'ai' as const,
          section: change.section,
          text,
        },
      ]
    })
  }

  async function recordPreparationEvidence(
    resumeId: string,
    ownerId: string | null,
    evidence: ContentEvidence[],
    failureMessage: string,
  ) {
    if (!evidence.length) return

    try {
      await updatePreparation(resumeId, ownerId, (record) => {
        const entries = new Map(record.evidence.map((item) => [item.id, item]))
        const resolutions = { ...record.resolutions }

        for (const item of evidence) {
          entries.set(item.id, item)
          delete resolutions[item.id]
        }

        return { ...record, evidence: [...entries.values()], resolutions }
      })
    } catch {
      onFailure(failureMessage)
    }
  }

  async function recordAppliedAiEvidence(
    resumeId: string,
    ownerId: string | null,
    section: ORDERType,
    after: unknown,
    before?: unknown,
  ) {
    await recordPreparationEvidence(
      resumeId,
      ownerId,
      collectSectionEvidence(section, after, 'ai', before),
      '简历已更新，但 AI 来源记录保存失败，请在导出前核对改写内容',
    )
  }

  return {
    plainText,
    sectionFields,
    collectSectionEvidence,
    evidencePath,
    derivedEvidence,
    recordPreparationEvidence,
    recordAppliedAiEvidence,
  }
}
