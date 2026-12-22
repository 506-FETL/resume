import type { ResumeAppearanceConfig } from '@/modules/resume/contracts/snapshot'
import { useMemo } from 'react'
import { resolveResumeAppearanceStyles } from '@/modules/template/application/runtime/resolve-appearance'
import { normalizeResumeAppearance } from '@/modules/resume/contracts/snapshot'

export function useResumeStyles(appearance: Partial<ResumeAppearanceConfig>) {
  return useMemo(
    () => resolveResumeAppearanceStyles(normalizeResumeAppearance(appearance)),
    [appearance],
  )
}
