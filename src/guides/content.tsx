import { articles } from './articles'
import { WritingDirectory, WritingGuide } from './writing'
import { ExampleList } from './examples'
import { ResumeExample } from './resume-example'
import {
  checker,
  match,
  examples,
  optimization,
  templates,
  writing,
} from './navigation'
import { OptimizationGuide } from './optimization'
import { samples } from './samples'
import { featured } from './featured'
import { TemplateDetail } from './template-detail'
import { TemplateGuide } from './templates'
import { Tool } from './tools/pages'

export const pages = [
  {
    ...templates,
    title: '简历模板库，单栏、双栏与时间轴预览',
    description:
      '查看十套简历模板的完整预览，按单栏、双栏和时间轴筛选。对照同一段产品设计经历的三种排法，选择适合自己的模板。',
    content: <TemplateGuide />,
  },
  {
    ...examples,
    title: '简历范例，按岗位查看完整简历与项目写法',
    description:
      '按岗位查看研发、产品设计、运营、销售、财务和应届生等简历范例。对照原句和改写，了解如何说明职责、展示项目成果并挑选模板。',
    content: <ExampleList />,
  },
  {
    ...optimization,
    title: 'AI 简历优化指南，按岗位要求改写项目经历',
    description:
      '从“优化用户体验”到断网保存和联网重试，对照前端简历的初稿、AI 追问和改写稿，核对个人分工。',
    content: <OptimizationGuide />,
  },
  ...samples.map((item) => ({
    ...item,
    parent: examples,
    content: <ResumeExample item={item} />,
  })),
  {
    ...writing,
    title: '简历写作指南，从第一份简历到投递和面试',
    description:
      '从没有实习经历、描述项目、量化成果到核对 AI 改写，按问题查找简历写作方法、岗位范例与投递前的检查步骤。',
    content: <WritingDirectory />,
  },
  ...articles.map((item) => ({
    ...item,
    parent: writing,
    content: <WritingGuide item={item} />,
  })),
  ...featured.map((item) => ({
    ...item,
    title: item.label + ' · ' + item.layout + '简历预览',
    description: item.feature + '。' + item.fit,
    parent: templates,
    content: <TemplateDetail item={item} />,
  })),
  {
    ...checker,
    parent: optimization,
    tool: true,
    title: '免费简历检查，在线核对联系方式、日期和占位内容',
    description:
      '粘贴简历正文，免费检查联系方式、教育和经历标题、日期顺序及疑似占位文字。查看具体修改建议，所有文字仅在当前浏览器中处理。',
    content: <Tool />,
  },
  {
    ...match,
    parent: optimization,
    tool: true,
    title: 'JD 关键词匹配，在线对照简历和职位描述',
    description:
      '免费对照简历与职位描述，提取岗位关键词，查找简历原句和未出现的词。支持手动指定关键词，无需登录，文字只在浏览器本地处理。',
    content: <Tool job />,
  },
]

export type Guide = (typeof pages)[number]
