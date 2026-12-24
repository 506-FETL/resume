import { z } from 'zod'

export const RESUME_FONT_FAMILIES = {
  sans: 'noto-sans-sc',
  ibmPlexSans: 'ibm-plex-sans-sc',
  serif: 'noto-serif-sc',
  wenkai: 'lxgw-wenkai',
  arimo: 'arimo',
  tinos: 'tinos',
  zcoolXiaowei: 'zcool-xiaowei',
} as const

export const DEFAULT_RESUME_FONT_FAMILY_NAME = 'Noto Sans SC Variable'

export const fontFamilyOptions = [
  { label: '思源黑体', value: RESUME_FONT_FAMILIES.sans },
  { label: 'IBM Plex Sans SC', value: RESUME_FONT_FAMILIES.ibmPlexSans },
  { label: '思源宋体', value: RESUME_FONT_FAMILIES.serif },
  { label: '霞鹜文楷', value: RESUME_FONT_FAMILIES.wenkai },
  { label: 'Arimo', value: RESUME_FONT_FAMILIES.arimo },
  { label: 'Tinos · 中西文混排', value: RESUME_FONT_FAMILIES.tinos },
  { label: '站酷小薇体', value: RESUME_FONT_FAMILIES.zcoolXiaowei },
] as const

export const fontFamilyEnum = z.enum([
  RESUME_FONT_FAMILIES.sans,
  RESUME_FONT_FAMILIES.ibmPlexSans,
  RESUME_FONT_FAMILIES.serif,
  RESUME_FONT_FAMILIES.wenkai,
  RESUME_FONT_FAMILIES.arimo,
  RESUME_FONT_FAMILIES.tinos,
  RESUME_FONT_FAMILIES.zcoolXiaowei,
])

export type ResumeFontFamily = z.infer<typeof fontFamilyEnum>

const LEGACY_FONT_FAMILY_MAP: Record<string, ResumeFontFamily> = {
  system: RESUME_FONT_FAMILIES.sans,
  'Microsoft YaHei': RESUME_FONT_FAMILIES.sans,
  SimHei: RESUME_FONT_FAMILIES.sans,
  Arial: RESUME_FONT_FAMILIES.sans,
  SimSun: RESUME_FONT_FAMILIES.serif,
  'Times New Roman': RESUME_FONT_FAMILIES.serif,
  Georgia: RESUME_FONT_FAMILIES.serif,
  KaiTi: RESUME_FONT_FAMILIES.wenkai,
}

export function normalizeResumeFontFamily(value: unknown): ResumeFontFamily {
  const parsed = fontFamilyEnum.safeParse(value)

  if (parsed.success) return parsed.data
  if (typeof value === 'string')
    return LEGACY_FONT_FAMILY_MAP[value] ?? RESUME_FONT_FAMILIES.sans

  return RESUME_FONT_FAMILIES.sans
}

export const fontConfigSchema = z.object({
  fontFamily: fontFamilyEnum.default(RESUME_FONT_FAMILIES.sans),
  fontSize: z.number().min(10).max(24).default(14),
})

export type FontConfigType = z.infer<typeof fontConfigSchema>

export const DEFAULT_FONT_CONFIG: FontConfigType = {
  fontFamily: RESUME_FONT_FAMILIES.sans,
  fontSize: 14,
}

export function normalizeFontConfig(value: unknown): FontConfigType {
  const input =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

  const parsed = fontConfigSchema.safeParse({
    ...DEFAULT_FONT_CONFIG,
    ...input,
    fontFamily: normalizeResumeFontFamily(input.fontFamily),
  })

  return parsed.success ? parsed.data : DEFAULT_FONT_CONFIG
}

export function getFontFamilyName(fontFamily: ResumeFontFamily) {
  switch (fontFamily) {
    case RESUME_FONT_FAMILIES.ibmPlexSans:
      return 'IBM Plex Sans SC'
    case RESUME_FONT_FAMILIES.serif:
      return 'Noto Serif SC Variable'
    case RESUME_FONT_FAMILIES.wenkai:
      return 'LXGW WenKai'
    case RESUME_FONT_FAMILIES.arimo:
      return 'Arimo Variable'
    case RESUME_FONT_FAMILIES.tinos:
      return 'Tinos'
    case RESUME_FONT_FAMILIES.zcoolXiaowei:
      return 'ZCOOL XiaoWei'
    default:
      return DEFAULT_RESUME_FONT_FAMILY_NAME
  }
}

export function getFontFamilyCSS(fontFamily: ResumeFontFamily) {
  const familyName = getFontFamilyName(fontFamily)

  if (
    fontFamily === RESUME_FONT_FAMILIES.arimo ||
    fontFamily === RESUME_FONT_FAMILIES.tinos
  )
    return `'${familyName}', 'Noto Sans SC Variable', sans-serif`
  if (fontFamily === RESUME_FONT_FAMILIES.zcoolXiaowei)
    return `'${familyName}', 'Noto Serif SC Variable', serif`

  const generic =
    fontFamily === RESUME_FONT_FAMILIES.serif ? 'serif' : 'sans-serif'

  return `'${familyName}', ${generic}`
}

export function getResumeFontWeights(fontFamily: ResumeFontFamily) {
  if (fontFamily === RESUME_FONT_FAMILIES.tinos)
    return { normal: 400, medium: 700, bold: 700 }
  if (fontFamily === RESUME_FONT_FAMILIES.zcoolXiaowei)
    return { normal: 400, medium: 400, bold: 400 }

  return fontFamily === RESUME_FONT_FAMILIES.wenkai
    ? { normal: 500, medium: 500, bold: 700 }
    : { normal: 400, medium: 600, bold: 700 }
}
