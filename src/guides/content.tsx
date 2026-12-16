import { ExampleList, ResumeExample } from './examples'
import { checker, match, examples, optimization, templates } from './navigation'
import { OptimizationGuide } from './optimization'
import { samples } from './samples'
import { featured } from './featured'
import { TemplateDetail } from './template-detail'
import { TemplateGuide } from './templates'
import { Tool } from './tools/pages'

const privacy = '无需登录，文字仅在本页处理，离开后清空。'

export const pages = [
  {
    ...templates,
    title: '简历模板怎么选？单栏、双栏与时间轴排版对比',
    heading: '简历模板怎么选？',
    description:
      '用同一份产品设计经历对比单栏、双栏和时间轴简历模板，了解每种布局的适用场景、分页和导出检查方法。',
    intro:
      '同一份产品设计经历，换三种排法。先看版式示意，再按自己的内容长度挑模板。',
    content: <TemplateGuide />,
  },
  {
    ...examples,
    title: '简历范例与写法，前端开发、产品设计和应届生',
    heading: '简历范例',
    description:
      '从前端开发、产品设计和应届生运营三份完整简历中，学习怎样描述个人职责、技术决策和校园项目，逐段核对改写依据。',
    intro:
      '三份虚构简历，从技术项目、设计决策和校园活动入手。每份都附有修改前的原文和改写理由。',
    content: <ExampleList />,
  },
  {
    ...optimization,
    title: 'AI 简历优化指南，按岗位要求改写项目经历',
    heading: 'AI 简历优化指南',
    description:
      '通过一段前端项目经历，学习如何用 AI 对照岗位要求、核实个人职责并改写简历，附可复用的提示词和提交前检查方法。',
    intro:
      '“优化了用户体验”到底改了什么？用一个虚构的前端项目，看看怎样把岗位要求转成能回答的问题。',
    content: <OptimizationGuide />,
  },
  ...samples.map((item) => ({
    ...item,
    heading: item.label,
    intro: item.question + ' 以下内容为虚构范例。',
    content: <ResumeExample item={item} />,
  })),
  ...featured.map((item) => ({
    ...item,
    title: item.label + '简历范例与填写建议，' + item.layout,
    heading: item.label + ' · ' + item.layout.split(' · ')[0] + '简历',
    description: item.feature + '。' + item.fit,
    intro: item.feature + '。',
    content: <TemplateDetail item={item} />,
  })),
  {
    ...checker,
    tool: true,
    title: '免费简历检查，在线核对联系方式、日期和占位内容',
    heading: checker.label,
    description:
      '粘贴简历正文，免费检查联系方式、教育和经历标题、日期顺序及疑似占位文字。查看具体修改建议，所有文字仅在当前浏览器中处理。',
    intro: '粘贴简历，核对投递前的五项细节。' + privacy,
    content: <Tool />,
  },
  {
    ...match,
    tool: true,
    title: 'JD 关键词匹配，在线对照简历和职位描述',
    heading: match.label,
    description:
      '免费对照简历与职位描述，提取岗位关键词，查找简历原句和未出现的词。支持手动指定关键词，无需登录，文字只在浏览器本地处理。',
    intro: '对照职位描述，找到简历中对应的原句。' + privacy,
    content: <Tool job />,
  },
]

export type Guide = (typeof pages)[number]
