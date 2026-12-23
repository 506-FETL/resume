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

export interface CreateTemplateResumeInput {
  template: TemplateRef
  example: ExampleRef
  mode: 'local' | 'cloud'
  displayName: string
  description: string
  /** 核对完成的正文；省略时沿用模板库的示例创建方式。 */
  content?: ResumeSchema & {
    order?: ORDERType[]
    visibility?: VisibilityFormType
  }
  /** 导入草稿保存操作身份，刷新后仍能确认同一次创建。 */
  operationId?: string
}

export interface PreviewedCreationResources {
  definition: TemplateDefinition
  example: ResumeExample
}

export interface TemplateCreationDraft {
  displayName: string
  description: string
  operation?: CreateTemplateResumeInput
}

export type { PreparedResumeCreation, CreationIdentity }

export interface CreatedTemplateResume {
  templateBinding: ResumeTemplateBinding
  resumeId: string
  mode: 'local' | 'cloud'
  displayName: string
  description: string
  createdAt: string
  updatedAt: string
  type: 'default'
}

export interface ResumeCreationPersistence {
  find: (
    prepared: PreparedResumeCreation,
  ) => Promise<CreatedTemplateResume | null>
  insert: (prepared: PreparedResumeCreation) => Promise<CreatedTemplateResume>
}

export class CreationOutcomeUnknownError extends Error {
  constructor() {
    super('暂时无法确认创建结果，请重试确认；不会重复创建简历')
    this.name = 'CreationOutcomeUnknownError'
  }
}

/** 仅表示本次调用在初次查询时终止，尚未尝试插入。 */
export class CreationLookupFailedError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : '创建前查询失败，请重试', {
      cause,
    })

    this.name = 'CreationLookupFailedError'
  }
}
