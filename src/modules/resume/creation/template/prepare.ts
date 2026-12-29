import type { TemplateSource } from '@/modules/template/contracts/source'
import type {
  CreatedTemplateResume,
  CreateTemplateResumeInput,
  CreationIdentity,
  PreparedResumeCreation,
  PreviewedCreationResources,
} from '@/modules/resume/creation/contracts/creation'
import {
  isCloudResumeId,
  offlineResumeId,
} from '@/modules/resume/contracts/identity'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import { resumeSchema } from '@/modules/resume/contracts/schema/form'
import { cloneResumeWithFreshEntryIds } from '@/modules/resume/contracts/schema/entry-id'
import { toTemplateBinding } from '@/modules/template/domain/binding'
import { TemplateResolutionError } from '@/modules/template/domain/definition-schema'
import { resolveTemplate } from '@/modules/template/application/runtime/resolve-template'

export async function prepareTemplateResume(
  input: CreateTemplateResumeInput,
  source: TemplateSource,
  identity: CreationIdentity,
  preview?: PreviewedCreationResources,
): Promise<PreparedResumeCreation> {
  if (!isCloudResumeId(identity.operationId))
    throw new Error('创建操作标识无效')
  if (input.mode === 'cloud' && !identity.ownerId)
    throw new Error('请先登录后创建云端简历')

  const binding = toTemplateBinding(input.template)

  const [definition, example] = preview
    ? [preview.definition, preview.example]
    : await Promise.all([
        resolveTemplate(source, binding),
        input.content
          ? Promise.resolve(null)
          : source.getExample(input.example),
      ])

  if (
    example &&
    (example.exampleId !== input.example.exampleId ||
      example.version !== input.example.version)
  )
    throw new TemplateResolutionError(
      'REFERENCE_MISMATCH',
      '示例版本与请求不一致',
    )

  let entryIndex = 0

  // 同一操作刷新后也必须保留条目身份，否则示例检查记录无法对应已保存正文。
  return {
    ...identity,
    resumeId:
      input.mode === 'local'
        ? offlineResumeId(identity.operationId)
        : identity.operationId,
    mode: input.mode,
    displayName: input.displayName.trim() || '我的简历',
    description: input.description.trim(),
    snapshot: {
      ...cloneResumeWithFreshEntryIds(
        preview && !input.content
          ? preview.example.content
          : resumeSchema.parse(input.content ?? example?.content),
        () => `${identity.operationId}:${entryIndex++}`,
      ),
      order: structuredClone(
        input.content?.order ?? example?.content.order ?? DEFAULT_ORDER,
      ),
      visibility: structuredClone(
        input.content?.visibility ??
          example?.content.visibility ??
          DEFAULT_VISIBILITY,
      ),
      type: 'default',
      templateBinding: binding,
      ...structuredClone(definition.appearanceDefaults),
    },
  }
}

export function createdResumeResult(
  prepared: PreparedResumeCreation,
  record: {
    resume_id: string
    display_name?: string | null
    description?: string | null
    created_at: string
    updated_at?: string | null
  },
): CreatedTemplateResume {
  return {
    resumeId: record.resume_id,
    mode: prepared.mode,
    displayName: record.display_name ?? prepared.displayName,
    description: record.description ?? '',
    createdAt: record.created_at,
    updatedAt: record.updated_at ?? record.created_at,
    type: 'default',
    templateBinding: prepared.snapshot.templateBinding,
  }
}
