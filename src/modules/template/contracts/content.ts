import type { CommentAnchorDocumentNode } from '@/modules/review/contracts/anchors'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { SkillItem } from '@/modules/resume/contracts/schema/form/qualifications/skillSpecialty'
import type { ResumePhoto } from '@/modules/resume/contracts/schema/form/identity/photo'

export type CommentNodes = ReadonlyMap<string, CommentAnchorDocumentNode>

export interface ContentField {
  sectionKey: keyof ResumeSchema
  entryId: string
  fieldKey: string
  nodeKey: string
  label: string
  labelRequired?: boolean
  text: string
}

export interface ExperienceContent {
  entryId: string
  title?: ContentField
  subtitle?: ContentField
  duration?: ContentField
  description?: { field: ContentField; html: string }
}

export interface SkillContent {
  field: ContentField
  proficiencyLevel: SkillItem['proficiencyLevel']
  displayType: SkillItem['displayType']
}

export type ContentBlock =
  | { kind: 'experience'; items: ExperienceContent[] }
  | { kind: 'richText'; field: ContentField; html: string }
  | { kind: 'skills'; items: SkillContent[] }
  | { kind: 'fieldList'; items: ContentField[] }
  | { kind: 'tagList'; items: ContentField[] }

export interface ContentSection {
  key: keyof ResumeSchema
  title: string
  blocks: ContentBlock[]
}

export interface ProfileContent {
  photo: ResumePhoto | null
  fields: ContentField[]
  name?: ContentField
  workYears?: ContentField
  jobIntent: ContentField[]
  meta: ContentField[]
  contact: ContentField[]
}

export interface AdaptedResumeContent {
  profile: ProfileContent | null
  sections: ContentSection[]
}

export function contentField(
  nodes: CommentNodes,
  sectionKey: keyof ResumeSchema,
  entryId: string,
  fieldKey: string,
  label: string,
): ContentField {
  const nodeKey = `${sectionKey}/${entryId}/${fieldKey}`

  return {
    sectionKey,
    entryId,
    fieldKey,
    nodeKey,
    label,
    text: nodes.get(nodeKey)?.text ?? '',
  }
}
