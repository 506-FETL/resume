import { backgroundFailure } from '@/lib/diagnostics'
import { parseLlmJsonObject } from '@/modules/model/contracts/parse-json'
import { applyDraftChanges } from '../../domain/variant/apply-changes'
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
import type { VariantGenerationPorts } from './ports'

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

export async function generateVariant(
  args: GenerateVariantArgs,
  scope: GenerationScope,
  { drafts, model, preparation, now }: VariantGenerationPorts,
): Promise<GeneratedVariant> {
  const { parentResumeId, jdText } = args
  const { signal, report, ownerId } = scope

  signal.throwIfAborted()

  if (jdText.trim().length < MIN_JD_CHARS)
    throw new Error(`岗位描述至少需要 ${MIN_JD_CHARS} 字`)

  // 只查真实父链，展示用的截断树和无权限时的占位节点都不能证明可派生。
  await drafts.assertCanDerive(parentResumeId)

  const source = await drafts.readParent(parentResumeId)

  signal.throwIfAborted()

  if (!source) throw new Error('源简历不存在')
  if (source.mode === 'cloud' && !ownerId) throw new Error('请先登录')

  const { keywords, summary } = await extractKeywords(args, scope, model)

  signal.throwIfAborted()
  report({ stage: 'keywords', keywords })

  const raw = await model.rewrite(
    { resumeJson: buildEditableView(source.snapshot), jdText, keywords },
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

  signal.throwIfAborted()

  const { changes } = parseVariantResponse(raw, {
    strict: true,
    snapshot: source.snapshot,
  })

  const { snapshot, metadata } = applyDraftChanges(source.snapshot, {
    changes,
    keywords,
    generatedAt: now(),
    matchRate: computeMatchRate,
  })

  const title = summary?.slice(0, 16) || keywords[0] || 'JD 变体'

  const draft = await drafts.save(
    {
      parent_resume_id: parentResumeId,
      display_name: (source.displayName || '简历') + ' - ' + title,
      description:
        'JD 变体 · ' + new Date(metadata.generatedAt).toLocaleDateString(),
      linked_jd_text: jdText,
      derived_status: 'ready',
      derived_metadata: metadata,
      snapshot,
    },
    ownerId,
    () => signal.throwIfAborted(),
  )

  // 副本已经保存，附属检查记录失败不应让用户重新生成。
  try {
    await preparation.flush(parentResumeId, ownerId)

    const original = await preparation.load(parentResumeId, ownerId)

    const evidence = new Map(
      [
        ...original.evidence,
        ...preparation.derive(source.metadata, source.snapshot),
      ].map((item) => [item.id, item]),
    )

    await preparation.update(draft.draftId, ownerId, () => ({
      ...original,
      evidence: [...evidence.values()],
    }))
  } catch (error) {
    backgroundFailure.save(error)
  }

  return { draft, metadata }
}
