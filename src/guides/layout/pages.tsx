import { articles } from '../catalog/articles'
import { WritingGuide } from '../writing/article'
import { WritingDirectory } from '../writing/directory'
import { ExampleList } from '../examples/directory'
import { ResumeExample } from '../examples/detail'
import {
  checker,
  match,
  examples,
  optimization,
  templates,
  writing,
} from '../navigation'
import { OptimizationGuide } from '../optimization/guide'
import { samples } from '../catalog/samples/catalog'
import { featured } from '../catalog/featured'
import { TemplateDetail } from '../templates/detail'
import { TemplateGuide } from '../templates/directory'
import { Tool } from '../tools/pages'

export const pages = [
  {
    ...templates,
    title: '在线简历模板 · 单栏、双栏和时间轴',
    description: `从简洁的黑白单栏到带照片的彩色双栏，${featured.length} 套简历模板均可预览整页，选好就能在线填写。`,
    content: <TemplateGuide />,
  },
  {
    ...examples,
    title: `简历范例 · ${samples.length} 份岗位简历及点评`,
    description:
      '按职位、技能或项目查找简历范例。每份简历都配有原稿对照、岗位点评和一道与项目有关的面试题。',
    content: <ExampleList />,
  },
  {
    ...optimization,
    title: 'AI 简历优化 · 怎么写清楚项目经历',
    description:
      '前端简历只写了“优化弱网环境下的操作体验”。让 AI 根据岗位要求追问几句，把离线盘点的实现过程补进简历。',
    content: <OptimizationGuide />,
  },
  ...samples.map((item) => ({
    ...item,
    label: item.shortLabel,
    parent: examples,
    content: <ResumeExample item={item} />,
  })),
  {
    ...writing,
    title: '简历写作指南 · 从第一份简历到面试',
    description:
      '没有实习经历能写什么？团队项目该怎么写个人分工？从校园活动到转行求职，结合简历原稿讲解常见的写作问题。',
    content: <WritingDirectory />,
  },
  ...articles.map((item) => ({
    ...item,
    parent: writing,
    content: <WritingGuide item={item} />,
  })),
  ...featured.map((item) => ({
    ...item,
    title:
      item.id === 'default'
        ? '应届生单栏简历模板 · 教育背景与项目排版示例'
        : item.label + ' · ' + item.layout + '简历预览',
    description: item.fit,
    parent: templates,
    content: <TemplateDetail item={item} />,
  })),
  {
    ...checker,
    parent: optimization,
    tool: true,
    title: '免费简历检查 · 联系方式、日期与漏填项',
    description:
      '快速找出简历中写反的起止日期、没替换的占位文字和可能遗漏的联系方式。正文只在本机检查，离开页面即清空。',
    content: <Tool />,
  },
  {
    ...match,
    parent: optimization,
    tool: true,
    title: 'JD 关键词匹配 · 简历与职位描述对照',
    description:
      '对照职位描述查找简历中的关键词，定位原句，修改后复查哪些词新增或不再出现。支持手动指定关键词，文字只在本机处理。',
    content: <Tool job />,
  },
]

export type Guide = (typeof pages)[number]
