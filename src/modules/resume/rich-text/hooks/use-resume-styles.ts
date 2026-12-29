import {
  type ResumeAppearanceConfig,
  normalizeResumeAppearance,
} from '@/modules/resume/contracts/schema/config/appearance'
import { useMemo } from 'react'
import { resolveResumeAppearanceStyles } from '@/modules/template/application/runtime/resolve-appearance'

export function useResumeStyles(appearance: Partial<ResumeAppearanceConfig>) {
  return useMemo(
    () => resolveResumeAppearanceStyles(normalizeResumeAppearance(appearance)),
    [appearance],
  )
}
