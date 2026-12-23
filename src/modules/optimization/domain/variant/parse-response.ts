import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { VariantChange } from '@/modules/resume/contracts/schema/variant/types'
import { parseLlmJsonObject } from '@/modules/model/contracts/parse-json'
import { parseCompletedJsonArrayItems } from '@/modules/model/contracts/partial-json'
import { variantChangeSchema } from '@/modules/resume/contracts/schema/variant'
import { MAX_CHANGES, MIN_CHANGES, REWRITE_AFTER_LENGTH_RATIO } from './limits'
import { assertVariantTarget } from '@/modules/resume/contracts/variant-target'

interface RawShape {
  changes?: unknown
}

export interface ParseVariantResult {
  changes: VariantChange[]
}

export function parseVariantResponse(
  raw: string,
  options: { strict: boolean; snapshot?: Partial<PersistedResumeSnapshot> },
): ParseVariantResult {
  const changes = options.strict
    ? parseLlmJsonObject<RawShape>(raw).changes
    : parseCompletedJsonArrayItems(raw, 'changes')

  const list = Array.isArray(changes) ? changes : []
  const valid: VariantChange[] = []

  for (const item of list) {
    const parsed = variantChangeSchema.safeParse(item)

    if (!parsed.success) {
      if (options.strict) {
        throw new Error(
          `AI 改写格式或路径无效：${parsed.error.issues[0]?.message ?? '未知错误'}`,
        )
      }

      continue
    }

    const c = parsed.data

    if (options.strict && options.snapshot) {
      // 过滤无变化/长度超限之前验证目标和原文，避免把失配输出当作成功过滤掉。
      assertVariantTarget(options.snapshot, c)
    }
    if (c.before === c.after) {
      continue
    }
    if (c.after.length > c.before.length * REWRITE_AFTER_LENGTH_RATIO) {
      continue
    }
    if (c.matchedKeywords.length === 0) {
      continue
    }
    if (valid.length < MAX_CHANGES) {
      valid.push(c)
    }
  }

  if (options.strict && valid.length < MIN_CHANGES) {
    throw new Error('AI 改写无效，请重试')
  }

  return { changes: valid }
}
