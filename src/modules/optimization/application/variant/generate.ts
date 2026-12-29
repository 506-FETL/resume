import { backgroundFailure } from '@/lib/diagnostics'
import { parseLlmJsonObject } from '@/modules/model/contracts/parse-json'
import {
  DraftConflict,
  type DraftRemoval,
} from '@/modules/resume/contracts/variant-draft'
import type { VariantChange } from '@/modules/resume/contracts/schema/variant/types'
import type {
  GenerateVariantArgs,
  GeneratedVariant,
  GenerationScope,
} from '../../contracts/variant'
import {
  buildEditableView,
  computeMatchRate,
} from '../../domain/variant/editable-view'
import { normalizedKeywords, MIN_JD_CHARS } from '../../domain/variant/limits'
import { parseVariantResponse } from '../../domain/variant/parse-response'
import type {
  SourceResume,
  VariantGenerationPorts,
  PreparationPort,
} from './ports'

async function extractKeywords(
  args: GenerateVariantArgs,
  { report }: GenerationScope,
  model: VariantGenerationPorts['model'],
) {
  if (args.reuseKeywords?.length)
    return { keywords: normalizedKeywords(args.reuseKeywords) }

  const raw = await model.parse(args.jdText, (update) =>
    report({ stage: 'parse', ...update }),
  )

  const parsed = parseLlmJsonObject<{ keywords?: unknown; summary?: unknown }>(
    raw,
  )

  return {
    keywords: normalizedKeywords(parsed.keywords),
    summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
  }
}

async function prepareDraft(
  args: GenerateVariantArgs,
  { ownerId, assertCurrent }: GenerationScope,
  source: SourceResume,
  preparation: PreparationPort,
) {
  const { parentResumeId, jdText, reuseKeywords } = args

  // 用用户的原始输入固定重试身份，模型重新解析出的关键词可能不同。
  const key = JSON.stringify([
    ownerId,
    parentResumeId,
    jdText,
    reuseKeywords ?? null,
    ...(args.forkedFrom
      ? [args.forkedFrom.draftId, args.forkedFrom.revision]
      : []),
  ])

  const release = (id: string) =>
    preparation.release(key, id).catch(backgroundFailure.cleanup)

  // 同步会改变父子编号。明确重试以选中的副本为准，保留它已有的准备记录。
  if (args.retryDraft) {
    const { draftId, revision } = args.retryDraft

    return {
      draftId,
      newlyReserved: false,
      retryRevision: revision,
      release: () => release(draftId),
    }
  }

  await preparation.flush(parentResumeId, ownerId)

  const original = await preparation.load(parentResumeId, ownerId)

  assertCurrent()

  const { draftId, newlyReserved } = await preparation.reserve(
    key,
    source.mode === 'offline',
  )

  assertCurrent()

  await preparation.update(draftId, ownerId, (existing) => ({
    ...original,
    ...existing,
    evidence: [
      ...new Map(
        [
          ...original.evidence,
          ...preparation.derive(source.metadata, source.snapshot),
          ...existing.evidence,
        ].map((item) => [item.id, item]),
      ).values(),
    ],
    resolutions: { ...original.resolutions, ...existing.resolutions },
  }))

  return {
    draftId,
    newlyReserved,
    release: () => release(draftId),
  }
}

export async function generateVariant(
  args: GenerateVariantArgs,
  scope: GenerationScope,
  { drafts, model, preparation, now }: VariantGenerationPorts,
): Promise<GeneratedVariant> {
  const { parentResumeId, jdText } = args
  const { assertCurrent, report, ownerId } = scope

  assertCurrent()

  if (jdText.trim().length < MIN_JD_CHARS)
    throw new Error(`岗位描述至少需要 ${MIN_JD_CHARS} 字`)

  // 只查真实父链，展示用的截断树和无权限时的占位节点都不能证明可派生。
  await drafts.assertCanDerive(parentResumeId)

  const source = await drafts.readParent(parentResumeId)

  assertCurrent()

  if (!source) throw new Error('源简历不存在')
  if (source.mode === 'cloud' && !ownerId) throw new Error('请先登录')

  const { keywords, summary } = await extractKeywords(args, scope, model)

  assertCurrent()
  report({ stage: 'keywords', keywords })

  const { draftId, newlyReserved, retryRevision, release } = await prepareDraft(
    args,
    scope,
    source,
    preparation,
  )

  assertCurrent()

  async function rejectConflict(error: unknown): Promise<never> {
    if (error instanceof DraftConflict) {
      if (error.reason !== 'in-progress') await release()

      assertCurrent()
      report({ stage: 'conflict' })
    }

    throw error
  }

  const draft = await drafts
    .clone({
      source,
      parentResumeId,
      draftId,
      newlyReserved,
      retryRevision,
      retryAttemptId: args.retryDraft?.attemptId,
      ownerId,
      jdText,
      keywords,
      summary,
      assertCurrent,
    })
    .catch(rejectConflict)

  assertCurrent()

  const target: DraftRemoval = {
    draftId,
    parentResumeId,
    revision: draft.revision,
    ownerId: draft.ownerId,
    status: 'generating',
  }

  if (draft.completed) {
    await release()
    assertCurrent()

    return { draft: { ...target, status: 'ready' }, metadata: draft.completed }
  }

  report({ stage: 'draft', draft: target })

  const raw = await model.rewrite(
    { resumeJson: buildEditableView(draft.snapshot), jdText, keywords },
    ({ content, reasoning }) => {
      let changes: VariantChange[] | undefined

      try {
        changes = parseVariantResponse(content ?? '', { strict: false }).changes
      } catch {
        // 流中间可能暂时只有半条建议，最终输出仍需完整校验。
      }

      report({ stage: 'rewrite', content, reasoning, changes })
    },
  )

  assertCurrent()

  const { changes } = parseVariantResponse(raw, {
    strict: true,
    snapshot: draft.snapshot,
  })

  const receipt = await drafts
    .apply(
      draft,
      {
        changes,
        keywords,
        generatedAt: now(),
        matchRate: computeMatchRate,
      },
      assertCurrent,
    )
    .catch(rejectConflict)

  await release()
  assertCurrent()

  return {
    draft: { ...target, status: 'ready', revision: receipt.revision },
    metadata: receipt.metadata,
  }
}
