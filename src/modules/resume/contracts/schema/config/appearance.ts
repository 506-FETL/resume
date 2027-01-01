import {
  DEFAULT_FONT_CONFIG,
  normalizeFontConfig,
  type FontConfigType,
} from './font'
import {
  DEFAULT_SPACING_CONFIG,
  normalizeSpacingConfig,
  type SpacingConfigType,
} from './spacing'
import {
  DEFAULT_THEME_CONFIG,
  normalizeThemeConfig,
  type ThemeConfigType,
} from './theme'

export interface ResumeAppearanceConfig {
  spacing: SpacingConfigType
  font: FontConfigType
  theme: ThemeConfigType
}

export interface ResumeAppearancePatch {
  spacing?: Partial<SpacingConfigType>
  font?: Partial<FontConfigType>
  theme?: Partial<ThemeConfigType>
}

export const DEFAULT_RESUME_APPEARANCE: ResumeAppearanceConfig = {
  spacing: DEFAULT_SPACING_CONFIG,
  font: DEFAULT_FONT_CONFIG,
  theme: DEFAULT_THEME_CONFIG,
}

export function hasPersistedAppearance(
  data: unknown,
): data is Partial<ResumeAppearanceConfig> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false
  }

  const record = data as Record<string, unknown>

  return (
    record.spacing !== undefined ||
    record.font !== undefined ||
    record.theme !== undefined
  )
}

export function normalizeResumeAppearance(
  value: ResumeAppearancePatch | null | undefined,
): ResumeAppearanceConfig {
  return {
    spacing: normalizeSpacingConfig({
      ...DEFAULT_SPACING_CONFIG,
      ...(value?.spacing ?? {}),
    }),
    font: normalizeFontConfig({
      ...DEFAULT_FONT_CONFIG,
      ...(value?.font ?? {}),
    }),
    theme: normalizeThemeConfig({
      ...DEFAULT_THEME_CONFIG,
      ...(value?.theme ?? {}),
    }),
  }
}

export function mergeResumeAppearance(
  base: ResumeAppearanceConfig,
  patch: ResumeAppearancePatch | null | undefined,
): ResumeAppearanceConfig {
  return normalizeResumeAppearance({
    spacing: { ...base.spacing, ...(patch?.spacing ?? {}) },
    font: { ...base.font, ...(patch?.font ?? {}) },
    theme: { ...base.theme, ...(patch?.theme ?? {}) },
  })
}
