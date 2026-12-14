import { getResumeSections } from '../shared/resume'
import { JD_STOPWORDS } from '../shared/const'
import { uniqueTerms } from '../shared/matches'
import { stableSerialize } from '@/lib/supabase/resume/history/snapshot'
import type { ResumeSchema } from '@/lib/schema'

const phrases =
  '前端开发 后端开发 性能优化 组件库 自动化测试 持续集成 微服务 分布式 高并发 需求分析 产品设计 用户研究 项目管理 用户增长 用户运营 数据分析 数据可视化 交互设计 视觉设计 设计系统 内容运营 活动策划 机器学习 深度学习 自然语言处理 沟通协调 跨部门协作 销售管理 商务拓展 财务分析'.split(
    ' ',
  )

const ignored = new Set([
  ...JD_STOPWORDS,
  '任职',
  '岗位职责',
  '任职要求',
  '加分项',
  '扎实',
  '至少',
  '包括',
  '以下',
  '使用',
  '掌握',
  '精通',
  '熟练',
  '相关专业',
  '拥有',
  '优秀',
  '较强',
  '丰富',
  '良好的',
  '可选',
  '岗位要求',
  '职位描述',
  '工作内容',
  'or',
  'to',
  'in',
  'an',
  'of',
  'as',
  'is',
  'on',
  'at',
  'be',
  'by',
  'we',
  'can',
  'are',
  'skills',
  'experience',
  'years',
  'strong',
  'knowledge',
  'required',
  'using',
  'work',
  'such',
  'plus',
  'ability',
  'including',
])

export function jobTerms(description: string) {
  const terms =
    description.match(
      /[A-Za-z][A-Za-z0-9]*(?:[.-][A-Za-z0-9]+)*(?:\+\+|#)?|[\u4e00-\u9fff]+/g,
    ) ?? []

  const result: string[] = []

  for (const token of terms) {
    if (/^[a-z]/i.test(token)) {
      if (
        !ignored.has(token.toLowerCase()) &&
        (token.length > 1 || token === 'C' || token === 'R')
      )
        result.push(token)

      continue
    }

    const known = phrases.filter((phrase) => token.includes(phrase))

    result.push(...known)

    for (const part of token.split(
      /和|与|或|及|的|负责|熟悉|熟练|掌握|精通|擅长|能够|进行|参与|具备|经验|优先|要求|相关|使用|以上|了解|拥有|有|完成|独立|支持|包括|等/,
    )) {
      if (
        part.length >= 2 &&
        part.length <= 8 &&
        !ignored.has(part) &&
        !known.some((term) => part.includes(term) || term.includes(part))
      )
        result.push(part)
    }
  }

  return uniqueTerms(result).slice(0, 24)
}

export function comparisonSections(resume: ResumeSchema) {
  return Object.fromEntries(
    getResumeSections(resume)
      .filter((section) => section.key !== 'basics')
      .map(({ key, lines }) => [key, lines]),
  )
}

// 仅用于判断上次分析的输入是否已变化，本地记录里无需再存一份简历正文。
export function resumeStamp(resume: ResumeSchema) {
  const text = stableSerialize(comparisonSections(resume))

  let hash = 2166136261

  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)

  return hash.toString(36)
}
