import type { LinkCheckpoint } from '@/modules/share/contracts/publication'
import { readShareGeneration } from '@/modules/share/store'

// 核实和创建共用提交时的账户代次，切换账户后不能沿用旧结果。
export function captureSubmission() {
  const generation = readShareGeneration()

  return {
    generation,
    assertCurrent() {
      if (readShareGeneration() !== generation)
        throw new Error('登录状态已变更，请重新加载')
    },
  }
}

// 用户确认仅结清所见回执，不进入创建或激活流程。
export async function confirmShareResult(checkpoint: LinkCheckpoint) {
  const { assertCurrent } = captureSubmission()

  const { acknowledgeShareCreation } =
    await import('@/modules/share/adapters/supabase/create-release')

  assertCurrent()

  await acknowledgeShareCreation(
    checkpoint.operationId,
    checkpoint.phase,
    checkpoint.phase === 'published' ? checkpoint.settingsRevision : null,
  )

  assertCurrent()
}
