import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type {
  PreparedResumeCreation,
  CreationIdentity,
} from '@/modules/resume/contracts/prepared-creation'
import type {
  TemplateDefinition,
  TemplateRef,
} from '@/modules/template/contracts/manifest'
import type {
  ExampleRef,
  ResumeExample,
} from '@/modules/template/contracts/source'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { VisibilityFormType } from '@/modules/resume/contracts/schema/visibility'

type CreationMode = 'local' | 'cloud'

export function creationDestination({
  preferred,
  cloudAvailable,
  currentResumeId,
}: {
  preferred?: CreationMode
  cloudAvailable: boolean
  currentResumeId?: string | null
}): CreationMode {
  if (preferred) return preferred
  if (
    !cloudAvailable ||
    (currentResumeId && isOfflineResumeId(currentResumeId))
  )
    return 'local'

  return 'cloud'
}

export interface CreateTemplateResumeInput {
  template: TemplateRef
  example: ExampleRef
  mode: CreationMode
  displayName: string
  description: string
  /** 核对完成的正文；省略时沿用模板库的示例创建方式。 */
  content?: ResumeSchema & {
    order?: ORDERType[]
    visibility?: VisibilityFormType
  }
  operationId?: string
}

export interface PreviewedCreationResources {
  definition: TemplateDefinition
  example: ResumeExample
}

export type { PreparedResumeCreation, CreationIdentity }

export interface CreatedTemplateResume {
  templateBinding: ResumeTemplateBinding
  resumeId: string
  mode: CreationMode
  displayName: string
  description: string
  createdAt: string
  updatedAt: string
  type: 'default'
}
