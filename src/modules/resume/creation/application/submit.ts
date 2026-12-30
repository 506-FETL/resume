import type {
  CreatedTemplateResume,
  CreatedResumeIdentity,
  CreationProgress,
  CreateTemplateResumeInput,
  PreparedResumeCreation,
  TemplateCreationDraft,
} from '../contracts/creation'
import {
  CreationOutcomeUnknownError,
  CreationWriteRejected,
} from '../contracts/creation'
import {
  isCloudResumeId,
  offlineResumeId,
} from '@/modules/resume/contracts/identity'

export type CreationOutcome =
  | {
      status: 'created'
      result: CreatedTemplateResume
      prepared: PreparedResumeCreation
    }
  | { status: 'not-written' | 'uncertain'; reason: unknown }

export function templateOperation(
  draft: TemplateCreationDraft,
  selection: Pick<CreateTemplateResumeInput, 'template' | 'example' | 'mode'>,
  createId: () => string,
) {
  const saved = draft.operation

  if (
    saved &&
    (!saved.operationId ||
      saved.template.templateId !== selection.template.templateId ||
      saved.template.templateVersion !== selection.template.templateVersion)
  )
    throw new Error('创建记录与当前模板不一致，请重新确认')

  return {
    operation: saved ?? {
      ...selection,
      displayName: draft.displayName.trim() || '示例简历',
      description: draft.description.trim(),
      operationId: createId(),
    },
    progress: saved
      ? (draft.progress ?? { phase: 'submitted' as const })
      : undefined,
    exampleSource: true,
  }
}

export async function createResume({
  prepare,
  persist,
  isCurrent,
}: {
  prepare: () => Promise<PreparedResumeCreation>
  persist: (prepared: PreparedResumeCreation) => Promise<CreatedTemplateResume>
  isCurrent: () => boolean
}): Promise<CreationOutcome> {
  let prepared: PreparedResumeCreation

  try {
    if (!isCurrent()) throw new Error('创建目标已改变，请重新确认')

    prepared = await prepare()

    if (!isCurrent()) throw new Error('创建目标已改变，请重新确认')
  } catch (reason) {
    return { status: 'not-written', reason }
  }

  try {
    const result = await persist(prepared)

    if (
      !isCurrent() ||
      result.resumeId !== prepared.resumeId ||
      result.mode !== prepared.mode
    )
      throw new CreationOutcomeUnknownError()

    return { status: 'created', result, prepared }
  } catch (reason) {
    if (reason instanceof CreationWriteRejected)
      return { status: 'not-written', reason }

    return { status: 'uncertain', reason }
  }
}

type ConfirmedProgress = Exclude<CreationProgress, { phase: 'submitted' }>

type SubmissionResult =
  | { status: 'created'; result: CreatedTemplateResume; bound: boolean }
  | {
      status: 'created-pending'
      step: 'progress' | 'binding' | 'cleanup'
      result: CreatedTemplateResume
      reason: Error
    }
  | { status: 'cancelled' }
  | { status: 'missing' | 'not-written' | 'uncertain'; reason: unknown }

interface Submission {
  operation: Pick<CreateTemplateResumeInput, 'operationId' | 'mode'>
  ownerId: string | null
  progress?: CreationProgress
  isCurrent: () => boolean
  reserve: () => Promise<void>
  write: () => Promise<CreationOutcome>
  read: (target: CreatedResumeIdentity) => Promise<CreatedTemplateResume | null>
  checkpoint: (progress: ConfirmedProgress) => Promise<void>
  recordEvidence?: (
    target: CreatedResumeIdentity,
    prepared?: PreparedResumeCreation,
  ) => Promise<void>
  bind?: (result: CreatedTemplateResume, recovering: boolean) => Promise<void>
  unlock: () => Promise<void>
  discard: () => Promise<void>
}

function creationTarget({
  operation,
  ownerId,
  progress,
  bind,
}: Submission): CreatedResumeIdentity {
  const { mode, operationId } = operation

  if (
    !isCloudResumeId(operationId) ||
    (mode !== 'cloud' && mode !== 'local') ||
    (mode === 'cloud' && !ownerId) ||
    (progress?.phase === 'binding' && (mode !== 'cloud' || !bind))
  )
    throw new Error('创建记录无效，请核实原账号和简历。')

  const resumeId = mode === 'local' ? offlineResumeId(operationId) : operationId

  if (
    progress &&
    progress.phase !== 'submitted' &&
    (progress.resumeId !== resumeId || progress.ownerId !== ownerId)
  )
    throw new Error('创建记录与当前账号或简历不一致，请核实原操作。')

  return { operationId, ownerId, mode, resumeId }
}

const cancelled = { status: 'cancelled' } as const

export async function submitCreation(
  input: Submission,
): Promise<SubmissionResult> {
  const { isCurrent, progress, bind } = input

  if (!isCurrent()) return cancelled

  const target = creationTarget(input)
  const { ownerId, resumeId } = target
  let result: CreatedTemplateResume
  let prepared: PreparedResumeCreation | undefined

  // 恢复只有读取能力。即使原创建回执丢失或保存在本地失败，也不能把空查询当成首次写入。
  if (progress) {
    let current: CreatedTemplateResume | null

    try {
      current = await input.read(target)
    } catch (cause) {
      return isCurrent()
        ? {
            status: 'uncertain',
            reason: new Error('暂时无法核实简历，请重试。', { cause }),
          }
        : cancelled
    }

    if (!isCurrent()) return cancelled
    if (!current)
      return {
        status: 'missing',
        reason: new Error(
          progress.phase === 'submitted'
            ? '暂未查到这份简历，请先到简历库核对。'
            : '原简历已删除或不可访问，已停止后续操作。',
        ),
      }

    result = current
  } else {
    try {
      await input.reserve()
    } catch (reason) {
      return isCurrent() ? { status: 'not-written', reason } : cancelled
    }

    if (!isCurrent()) return cancelled

    let outcome: CreationOutcome

    try {
      outcome = await input.write()
    } catch (reason) {
      return { status: 'uncertain', reason }
    }

    if (!isCurrent()) return cancelled
    if (outcome.status !== 'created') {
      if (outcome.status === 'not-written') await input.unlock()

      return outcome
    }

    prepared = outcome.prepared
    result = outcome.result
  }

  if (result.resumeId !== resumeId || result.mode !== target.mode)
    return { status: 'uncertain', reason: new CreationOutcomeUnknownError() }

  const needsBinding =
    progress?.phase !== 'cleanup' && target.mode === 'cloud' && Boolean(bind)

  const pending = (
    step: 'binding' | 'progress' | 'cleanup',
    message: string,
    cause: unknown,
  ): SubmissionResult =>
    isCurrent()
      ? {
          status: 'created-pending',
          result,
          step,
          reason: new Error(message, { cause }),
        }
      : cancelled

  if (input.recordEvidence && (!progress || progress.phase === 'submitted')) {
    try {
      await input.recordEvidence(target, prepared)
    } catch (cause) {
      return pending(
        'progress',
        '简历已创建，示例检查记录尚未保存。请重试确认。',
        cause,
      )
    }

    if (!isCurrent()) return cancelled
  }

  if (needsBinding && bind) {
    // 只有岗位关联会产生第二笔业务写入。普通创建可直接清理草稿。
    if (progress?.phase !== 'binding') {
      try {
        await input.checkpoint({
          phase: 'binding',
          ownerId,
          resumeId,
        })
      } catch (cause) {
        return pending(
          'progress',
          '简历已创建，但本机未能保存处理进度，请重试核实。',
          cause,
        )
      }
    }

    if (!isCurrent()) return cancelled

    try {
      await bind(result, Boolean(progress))
    } catch (cause) {
      return pending(
        'binding',
        '简历已创建，岗位关联尚未确认。请回原岗位核对。',
        cause,
      )
    }

    if (!isCurrent()) return cancelled

    try {
      await input.checkpoint({ phase: 'cleanup', ownerId, resumeId })
    } catch (cause) {
      return pending(
        'progress',
        '简历已关联岗位，但本机未能保存处理进度，请重试核实。',
        cause,
      )
    }
  }

  if (!isCurrent()) return cancelled

  try {
    await input.discard()
  } catch (cause) {
    // 普通创建只在清理失败时补记进度，重试不用再加载示例。
    if (isCurrent() && !needsBinding && progress?.phase !== 'cleanup') {
      try {
        await input.checkpoint({ phase: 'cleanup', ownerId, resumeId })
      } catch (error) {
        return pending(
          'cleanup',
          '简历已创建，但本机无法保存清理进度，请重试确认。',
          error,
        )
      }
    }

    return pending(
      'cleanup',
      '简历已创建，草稿未清除。重试只会核实简历并清理草稿。',
      cause,
    )
  }

  return isCurrent()
    ? { status: 'created', result, bound: needsBinding }
    : cancelled
}
