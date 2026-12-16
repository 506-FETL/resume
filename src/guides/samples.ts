import { articles } from './articles'
import { featured } from './featured'
import { examples } from './navigation'
import { engineering } from './samples/engineering'
import { product } from './samples/product'
import { operations } from './samples/operations'
import { management } from './samples/management'
import { campus } from './samples/campus'

export const samples = [
  {
    slug: 'frontend-developer',
    group: '技术研发',
    topic: 'project-experience',
    templateId: 'classic-ribbon',
    label: '前端开发工程师简历范例',
    description:
      '前端简历里的项目经历怎么写？对照图书盘点课程作业和仓库手持机项目，看看独立开发、团队分工和断网测试的结果分别怎么写。',
    name: '林澈',
    role: '前端开发工程师',
    email: 'lin@example.com',
    education: '信息管理与信息系统 · 本科 · 2022 年毕业',
    skills: 'TypeScript、React、IndexedDB、Playwright',
    experience: '云栈仓储 · 前端开发工程师',
    period: '2022.07 — 至今',
    duties:
      '用 React 和 TypeScript 开发盘点和货位查询页面。跟仓管员核对扫码、修改数量和交班时的操作，把现场遇到的问题整理成测试用例。',
    project: '仓库手持终端离线盘点',
    projectDate: '2025.07 — 2025.09',
    focus:
      '断网时将盘点记录暂存到 IndexedDB，恢复联网后沿用原编号重试，收到服务端确认后清除本地记录。',
    mark: '将盘点记录暂存到 IndexedDB',
    evidence:
      '与后端约定按记录编号去重。用 Playwright 测试离线录入、刷新后恢复，以及提交成功但未收到回执时的重试。',
    proofMark: '提交成功但未收到回执',
    before: '负责盘点页面开发，优化弱网环境下的操作体验。',
    reason:
      '仓库里没信号，刚扫完的货还要再扫一遍吗？林澈用这个场景解释了为什么要用 IndexedDB。你的技能栏里如果也列了好几种技术，不妨挑一项，在项目里写写它帮用户解决了什么麻烦。',
    proof:
      '仓库后台已经收到这笔盘点，手持机却还显示待提交。再发一次，怎么避免把同一箱货算两遍？',
  },
  {
    slug: 'product-designer',
    group: '产品与设计',
    topic: 'pdf',
    templateId: 'navy-sidebar',
    label: '产品设计师简历范例',
    description:
      '客服办部分退款时，总要切回订单页查余额。陈禾的作品集展示了新表单，简历里写的是这个字段为什么要挪位置。',
    name: '陈禾',
    role: '产品设计师',
    email: 'he@example.com',
    education: '视觉传达设计 · 本科 · 2023 年毕业',
    skills: 'Figma、交互原型、可用性走查、组件规范',
    experience: '禾川零售 · 产品设计师',
    period: '2023.08 — 至今',
    duties:
      '负责电商售后工作台的退款、换货流程设计。跟班观察客服处理工单，制定金额输入框、报错提示和确认弹窗的交互规范。',
    project: '退款申请页改版',
    projectDate: '2025.03 — 2025.05',
    focus:
      '将可退余额移到输入框旁，客服填写退款金额时无需切回订单详情。申请金额超过余额时，在输入框下方显示超出部分。',
    mark: '可退余额移到输入框旁',
    evidence:
      '和产品经理核对部分退款规则，绘制余额为零、全额退清及超额申请的原型。与前端逐项验收错误提示的显示和清除时机。',
    proofMark: '错误提示的显示和清除时机',
    before: '重新梳理退款页面的信息层级，简化操作流程。',
    reason:
      '产品设计师的作品集能让人看到改版后的表单。但光看截图，很难知道客服以前每退一笔钱，都要切回订单详情查余额。陈禾把省下来的这一步写进了简历。',
    proof:
      '客服输多了 10 元，又把金额改到刚好等于可退余额。提示应该在哪一刻消失？',
  },
  {
    slug: 'new-graduate',
    group: '校园与转行',
    topic: 'no-internship',
    templateId: 'default',
    label: '应届生简历范例',
    templateTip:
      '模板自带一段实习示例。点“编辑简历”，关闭“实习经验”旁的开关即可隐藏。手机上在“管理栏目”里关闭并确认。',
    description:
      '没有实习经历的应届生怎样写活动运营简历？看周乔如何分栏写阅读周课程项目和读书会招募，再预览教育背景排在前面的单栏模板。',
    name: '周乔',
    role: '活动运营 · 应届生',
    email: 'qiao@example.com',
    education: '传播学 · 本科 · 2026 年毕业',
    skills: '活动招募文案、问卷设计、Excel 数据透视表',
    experience: '校读书会 · 活动组成员',
    period: '2024.09 — 2025.06',
    duties:
      '根据往期读者提问撰写读书会招募推文，通知报名同学活动地点。现场核对签到名单，登记候补读者。',
    project: '校园阅读周报名管理 · 课程实践',
    projectDate: '2025.04 — 2025.05',
    focus:
      '按学号和活动时段筛查重复报名，逐一联系场次冲突的同学，确认最终选择后分场制作签到表。',
    mark: '按学号和活动时段筛查',
    evidence:
      '分别统计各场的报名、取消和签到人数。复盘时提议在报名确认页标明已选场次。',
    proofMark: '报名、取消和签到人数',
    before: '协助组织校园阅读周，负责报名和现场沟通。',
    reason:
      '应聘活动运营，哪怕只负责过报名，也有值得展开的细节。周乔把学号和场次放在一起查，既找出了时间冲突的报名，又保留了同一个人参加不同场次的记录。',
    proof:
      '有人取消后，候补同学顶上了。要算这一场的到场率，你会用哪份名单做分母？',
  },
  ...engineering,
  ...product,
  ...operations,
  ...management,
  ...campus,
].map((sample) => {
  const template = featured.find((item) => item.id === sample.templateId)
  const article = articles.find((item) => item.topic === sample.topic)

  if (!template || !article)
    throw new Error('范例缺少对应模板或指南 ' + sample.slug)

  return {
    ...sample,
    shortLabel: sample.label.replace(/简历范例$/, ''),
    title: sample.label + ' · ' + sample.project,
    template,
    article,
    lead: 'sample' in article.action && article.action.sample === sample.slug,
    use: template.use,
    path: examples.path + '/' + sample.slug,
  }
})

export type Sample = (typeof samples)[number]

export const developer = samples.find(
  (item) => item.slug === 'frontend-developer',
)!
