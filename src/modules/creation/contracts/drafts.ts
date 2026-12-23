import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { VisibilityFormType } from '@/modules/resume/contracts/schema/visibility'
import type { CreateTemplateResumeInput, CreationProgress } from './creation'

export type ResumeProfile = 'graduate' | 'experienced' | 'career-change'

export interface CreationTemplateSelection extends Pick<
  CreateTemplateResumeInput,
  'template' | 'example'
> {
  name: string
}

export type CreationContent = ResumeSchema & {
  order?: ORDERType[]
  visibility?: VisibilityFormType
}

export interface ImportDraft {
  displayName: string
  description: string
  sourceText: string
  sourceName: string
  content: CreationContent | null
  contentSource?: 'import' | 'profile' | 'template' | 'blank'
  creationMode?: 'local' | 'cloud'
  selectedTemplate?: CreationTemplateSelection
  unassignedText: string
  warnings: string[]
  profile: ResumeProfile
  updatedAt: string
  creation?: {
    operationId: string
    /** 旧草稿未记录岗位。新操作用 null 明确表示未关联岗位。 */
    jobId?: string | null
    expectedResumeId?: string | null
    mode: 'local' | 'cloud'
    displayName: string
    description?: string
    selection?: CreationTemplateSelection
    /** 旧版草稿只有这一标记。已有提交意图时优先只读核实。 */
    submitted?: boolean
    progress?: CreationProgress
  }
}
