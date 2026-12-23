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

// 恢复时目的地已固定，登录状态或当前打开的简历变化都不能把原操作改投另一处。
export function creationDestination({
  operation,
  preferred,
  cloudAvailable,
  currentResumeId,
}: {
  operation?: { mode: CreationMode }
  preferred?: CreationMode
  cloudAvailable: boolean
  currentResumeId?: string | null
}): CreationMode {
  if (operation) return operation.mode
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
  /** 导入草稿保存操作身份，刷新后仍能确认同一次创建。 */
  operationId?: string
}

export interface PreviewedCreationResources {
  definition: TemplateDefinition
  example: ResumeExample
}

// 已提交的操作只能查回。确认后先持久化待办，再允许产生下一步的副作用。
export type CreationProgress =
  | { phase: 'submitted' }
  | { phase: 'binding' | 'cleanup'; ownerId: string | null; resumeId: string }

export type CreatedResumeIdentity = Pick<
  PreparedResumeCreation,
  'mode' | 'operationId' | 'ownerId' | 'resumeId'
>

export interface TemplateCreationDraft {
  displayName: string
  description: string
  operation?: CreateTemplateResumeInput
  progress?: CreationProgress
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

export interface ResumeCreationPersistence {
  find: (
    prepared: PreparedResumeCreation,
  ) => Promise<CreatedTemplateResume | null>
  insert: (prepared: PreparedResumeCreation) => Promise<CreatedTemplateResume>
}

export class CreationOutcomeUnknownError extends Error {
  constructor(cause?: unknown) {
    super('暂时无法确认创建结果，请重试确认。不会重复创建简历。', { cause })
    this.name = 'CreationOutcomeUnknownError'
  }
}

/** 只有存储端明确拒绝或回滚，才可以释放新操作的身份。 */
export class CreationWriteRejected extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'CreationWriteRejected'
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
