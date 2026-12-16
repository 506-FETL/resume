export const templates = { path: '/resume-templates', label: '简历模板' }

export const examples = { path: '/resume-examples', label: '简历范例' }

export const optimization = {
  path: '/ai-resume-optimization',
  label: 'AI 简历优化',
}

export const checker = { path: '/resume-checker', label: '免费简历检查' }

export const match = { path: '/jd-match', label: 'JD 关键词匹配' }

export const writing = { path: '/resume-writing', label: '简历写作指南' }

export const tools = [checker, match]

export const navigation = [
  templates,
  examples,
  { ...writing, label: '写作指南' },
  optimization,
]
