import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import {
  type ResumeAppearanceConfig,
  DEFAULT_RESUME_APPEARANCE,
  hasPersistedAppearance,
  normalizeResumeAppearance,
} from '@/modules/resume/contracts/schema/config/appearance'

export const LEGACY_STORAGE_KEY = 'resume-config-storage'

export function readLegacyLocalAppearance(): ResumeAppearanceConfig | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }

  const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY)

  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw)

    return normalizeResumeAppearance(parsed?.state)
  } catch {
    return null
  }
}

export function hydrateOfflineResumeData(
  data: Partial<PersistedResumeSnapshot> | undefined,
): Partial<PersistedResumeSnapshot> {
  if (hasPersistedAppearance(data)) {
    return data
  }

  const appearance = readLegacyLocalAppearance() ?? DEFAULT_RESUME_APPEARANCE

  return {
    ...(data ?? {}),
    ...appearance,
  }
}
