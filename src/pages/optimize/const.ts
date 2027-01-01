import { FIELD_LABELS } from '@/modules/resume/contracts/field-labels'
import type {
  AnalysisState,
  Severity,
  SeverityConfigVariant,
  SuggestionKind,
} from './types'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'

export { ANALYSIS_COST } from '../../../supabase/functions/shared/model-contract'

export const SCORE_LABELS = {
  job_match: '岗位定位与相关性',
  content_completeness: '内容充分度',
  impact_quantification: '成果与证据强度',
  ats_parsing: 'ATS 可解析性',
  format_readability: '表达与阅读体验',
}

export const SCORE_AXIS_LABELS = {
  job_match: '岗位匹配',
  content_completeness: '内容充分',
  impact_quantification: '成果证据',
  ats_parsing: 'ATS 解析',
  format_readability: '阅读体验',
}

export const severityConfig: Record<Severity, SeverityConfigVariant> = {
  high: {
    label: '严重问题',
    icon: AlertCircle,
    textColor: 'text-red-600 dark:text-red-400',
    bgColor: 'bg-red-50/50 dark:bg-red-950/20',
    borderColor: 'border-red-200/60 dark:border-red-900/40',
    badgeBg: 'bg-red-100 dark:bg-red-900/30',
    badgeText: 'text-red-700 dark:text-red-300',
  },
  medium: {
    label: '警告',
    icon: AlertTriangle,
    textColor: 'text-amber-600 dark:text-amber-400',
    bgColor: 'bg-amber-50/50 dark:bg-amber-950/20',
    borderColor: 'border-amber-200/60 dark:border-amber-900/40',
    badgeBg: 'bg-amber-100 dark:bg-amber-900/30',
    badgeText: 'text-amber-700 dark:text-amber-300',
  },
  low: {
    label: '建议优化',
    icon: Info,
    textColor: 'text-blue-600 dark:text-blue-400',
    bgColor: 'bg-blue-50/50 dark:bg-blue-950/20',
    borderColor: 'border-blue-200/60 dark:border-blue-900/40',
    badgeBg: 'bg-blue-100 dark:bg-blue-900/30',
    badgeText: 'text-blue-700 dark:text-blue-300',
  },
}

export const FIELD_LABEL_MAP: Record<string, string> = {
  ...FIELD_LABELS,
  name: '姓名',
  label: '技能名称',
  skills: '技能列表',
  certificates: '证书列表',
  eduInfo: '教育经历描述',
}

// 熟练度对应百分比
export const PROFICIENCY_MAP: Record<string, number> = {
  一般: 50,
  良好: 65,
  熟练: 80,
  擅长: 85,
  精通: 95,
}

// 编辑器
export const KIND_CONFIG: Record<
  SuggestionKind,
  { label: string; color: string; bg: string }
> = {
  replace_text: {
    label: '替换文本',
    color: 'text-blue-600 dark:text-blue-400',
    bg: 'bg-blue-500/10 border-blue-500/20',
  },
  replace_value: {
    label: '替换值',
    color: 'text-purple-600 dark:text-purple-400',
    bg: 'bg-purple-500/10 border-purple-500/20',
  },
  fill_field: {
    label: '填充字段',
    color: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-500/10 border-emerald-500/20',
  },
  normalize_date: {
    label: '规范日期',
    color: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20',
  },
}

export const PROFICIENCY_LEVELS = [
  '一般',
  '良好',
  '熟练',
  '擅长',
  '精通',
] as const

export const DISPLAY_TYPES = [
  { value: 'text', label: '文字' },
  { value: 'percentage', label: '百分比' },
] as const

// 预设技能
export const PRESET_SKILLS = [
  'JavaScript',
  'TypeScript',
  'React',
  'Vue',
  'Node.js',
  'Python',
  'Java',
  'Go',
  'SQL',
  'Git',
]

// 预设证书
export const PRESET_CERTIFICATES = [
  'CET-4',
  'CET-6',
  '计算机二级',
  '普通话证书',
  '驾驶证',
  '教师资格证',
]

// 初始状态
export const ANALYSIS_INITIAL_STATE: AnalysisState = {
  status: 'idle',
  logs: {},
  reasoning: '',
  content: '',
}
