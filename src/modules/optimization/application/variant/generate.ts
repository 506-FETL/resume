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
import {
  MAX_KEYWORDS,
  MIN_KEYWORDS,
  MAX_VARIANT_DEPTH,
} from '../../domain/variant/limits'
import { parseVariantResponse } from '../../domain/variant/parse-response'
import type {
  SourceNode,
  SourceResume,
  VariantGenerationPorts,
  PreparationPort,
} from './ports'

function depthOf(root: SourceNode, target: string, depth = 0): number {
  if (root.resumeId === target) return depth

  for (const child of root.children) {
    const result = depthOf(child, target, depth + 1)

    if (result >= 0) return result
  }

  return -1
}

async function extractKeywords(
  args: GenerateVariantArgs,
  { report, assertCurrent }: GenerationScope,
  model: VariantGenerationPorts['model'],
) {
  if (args.reuseKeywords?.length) return { keywords: args.reuseKeywords }

  const raw = await model.parse(args.jdText, (update) =>
    report({ stage: 'parse', ...update }),
  )

  assertCurrent()

  const parsed = parseLlmJsonObject<{ keywords?: unknown; summary?: unknown }>(
    raw,
  )

  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.filter((item): item is string => typeof item === 'string')
    : []

  if (keywords.length < MIN_KEYWORDS)
    throw new Error('JD 关键词太少，请粘贴更完整的 JD')

  return {
    keywords: Array.from(new Set(keywords)).slice(0, MAX_KEYWORDS),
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

  await preparation.flush(parentResumeId, ownerId)
  assertCurrent()

  const original = await preparation.load(parentResumeId, ownerId)

  assertCurrent()

  // 用用户的原始输入固定重试身份，模型重新解析出的关键词可能不同。
  const key = JSON.stringify([
    ownerId,
    parentResumeId,
    jdText,
    reuseKeywords ?? null,
  ])

  const draftId = await preparation.reserve(key, source.mode === 'offline')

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
    release: () => preparation.release(key, draftId).catch(() => undefined),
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

  // 旧记录可能没有完整谱系。仅在能确认深度已达上限时拦截。
  const lineage = await drafts.lineage(parentResumeId).catch(() => null)

  assertCurrent()

  if (lineage && depthOf(lineage.root, parentResumeId) >= MAX_VARIANT_DEPTH)
    throw new Error(
      `派生层级过深（已达 ${MAX_VARIANT_DEPTH} 层），请基于原始简历派生`,
    )

  const { keywords, summary } = await extractKeywords(args, scope, model)

  assertCurrent()
  report({ stage: 'keywords', keywords })

  const source = await drafts.readParent(parentResumeId)

  assertCurrent()

  if (!source) throw new Error('源简历不存在')
  if (source.mode === 'cloud' && !ownerId) throw new Error('请先登录')

  const { draftId, release } = await prepareDraft(
    args,
    scope,
    source,
    preparation,
  )

  assertCurrent()

  async function rejectConflict(error: unknown): Promise<never> {
    if (error instanceof DraftConflict) {
      await release()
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

  assertCurrent()
  await release()
  assertCurrent()

  return {
    draft: { ...target, status: 'ready', revision: receipt.revision },
    metadata: receipt.metadata,
  }
}
