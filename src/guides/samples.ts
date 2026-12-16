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
    mark: '收到服务端确认后再移出待同步列表',
    proofMark: '提交后响应丢失',
    lead: '断网时，仓管员照常录入。重新联网后，哪一步才算盘点成功？',
    group: '技术研发',
    topic: 'project-experience',
    templateId: 'classic-ribbon',
    fit: '离线保存、联网重试和服务端确认放在同一段，按操作顺序写。',
    label: '前端开发工程师简历范例',
    title: '前端开发工程师简历范例 · 断网盘点与数据同步',
    description:
      '以仓库盘点工具为例，展示前端工程师怎样在简历中写清断网保存、恢复同步和重复提交处理，附项目原文与改写依据。',
    name: '林澈',
    role: '前端开发工程师',
    email: 'lin@example.com',
    intro:
      '负责仓储系统的移动端页面，主要使用 React 和 TypeScript。日常工作包括盘点录入、异常恢复和前后端接口联调。',
    education: '信息管理与信息系统 · 本科 · 2022 年毕业',
    skills: 'TypeScript、React、IndexedDB、Playwright',
    experience: '云栈仓储 · 前端开发工程师',
    period: '2022.07 — 至今',
    duties:
      '维护仓库手持终端上的盘点和货位查询页面，与仓管员核对扫码、改数和交班流程。负责把现场反馈整理成可复现的测试步骤。',
    project: '移动盘点工具',
    projectDate: '2025.07 — 2025.09',
    before: '参与仓库盘点页面开发，优化了用户体验。',
    focus:
      '在弱网库区，将待提交的盘点记录写入 IndexedDB。恢复联网后按记录编号重试，收到服务端确认后再移出待同步列表。',
    evidence:
      '与后端约定用同一记录编号识别重复请求。用 Playwright 覆盖断网录入、刷新重开和提交后响应丢失三种情况。',
    note: '本地保存和提交成功',
    reason:
      '浏览器里还有记录，只能证明数据没丢。删掉本地副本要等到服务端确认，否则重试失败时就找不回这条记录了。',
    check:
      '如果去重由后端独立完成，写明你传递了哪个标识。没有参与接口设计，就只写前端重试和验证的部分。',
    proof:
      '准备一段可演示的操作。断网后录入一条记录，刷新页面，再恢复网络，分别查看待同步列表和服务端记录。',
  },
  {
    slug: 'product-designer',
    mark: '把可退余额放在申请金额旁',
    proofMark: '申请超额',
    lead: '客服每退一笔款，都得在订单详情和退款表单之间来回查余额。',
    group: '产品与设计',
    topic: 'pdf',
    templateId: 'navy-sidebar',
    fit: '把工具和作品集入口放在侧栏，右侧展开退款界面的设计取舍。',
    label: '产品设计师简历范例',
    title: '产品设计师简历范例 · 退款页改版与表单校验',
    description:
      '用退款页改版示范产品设计师如何描述信息层级、表单校验和协作分工，附简历正文及作品集自查方法。',
    name: '陈禾',
    role: '产品设计师',
    email: 'he@example.com',
    intro:
      '专注电商售后工具的交互设计，跟随客服观察工单处理流程，把业务规则整理成界面状态和验收场景。',
    education: '视觉传达设计 · 本科 · 2023 年毕业',
    skills: 'Figma、交互原型、可用性走查、组件规范',
    experience: '禾川零售 · 产品设计师',
    period: '2023.08 — 至今',
    duties:
      '负责售后工作台的退款与换货流程，维护金额输入、错误提示和确认弹窗的设计规范，参与上线前的交互验收。',
    project: '退款申请页改版',
    projectDate: '2025.03 — 2025.05',
    before: '负责退款页面改版，让界面更简洁易用。',
    focus:
      '客服要在订单详情与退款表单之间来回核对金额。我把可退余额放在申请金额旁，输入超额时在字段下方显示超出的金额。',
    evidence:
      '与产品经理核对部分退款规则，绘制余额为零、恰好退完和申请超额三种状态。与开发逐项走查提示出现和消失的时机。',
    note: '可退余额放在哪儿',
    reason:
      '“更简洁”看不出界面改了什么。写出客服原来得切换两页，再对照作品集里的新表单，改动就一目了然。',
    check:
      '如果你只做了视觉规范，写明字号、颜色和提示位置的取舍。退款规则若由产品经理制定，写清分工。',
    proof: '作品集中并排放旧表单和新原型，标出可退余额，再演示一次超额输入。',
  },
  {
    slug: 'new-graduate',
    mark: '用学号和时段筛出冲突记录',
    proofMark: '报名、取消和实际签到分列汇总',
    lead: '应聘活动运营，周乔用一张阅读周报名表写了第一段项目经历。',
    group: '校园与转行',
    topic: 'no-internship',
    templateId: 'default',
    fit: '教育背景之后先写读书会的实际分工，再补充一次课程实践。',
    label: '应届生简历范例',
    title: '应届生简历范例 · 从校园读书会到活动运营',
    description:
      '没有正式实习时，怎样把校园活动与课程项目写进第一份运营简历？查看完整示例、报名流程改写和材料核对清单。',
    name: '周乔',
    role: '活动运营 · 应届生',
    email: 'qiao@example.com',
    intro:
      '求职方向为线下活动运营。在校期间负责读书会报名、场地通知和活动复盘，熟悉从招募到签到的组织流程。',
    education: '传播学 · 本科 · 2026 年毕业',
    skills: '问卷设计、电子表格、数据透视表、活动文案',
    experience: '校读书会 · 活动组成员',
    period: '2024.09 — 2025.06',
    duties:
      '整理往期读者提问，撰写招募推文。活动前核对报名名单，活动当天负责签到和候补登记。',
    project: '校园阅读周 · 课程实践',
    projectDate: '2025.04 — 2025.05',
    before: '积极参与校园活动，锻炼了沟通能力。',
    focus:
      '有同学报名参加了两场时间冲突的活动。我用学号和时段筛出冲突记录，逐一确认场次，再按场次整理签到表。',
    evidence:
      '活动后将报名、取消和实际签到分列汇总，在复盘会上提出报名确认页增加场次提醒的建议。',
    note: '活动结束后留下的报名表',
    reason:
      '“沟通能力”太笼统。遇到重复报名，谁联系同学、怎么确认场次、最后交了哪张表，这些都能在面试中说清。',
    check:
      '课程项目写明课程背景，社团活动标清自己的角色。提出的建议若尚未实施，就用“提出”，不要写成“上线”。',
    proof:
      '可以准备一张空白签到表和去除个人信息的复盘提纲。若要写到场率，先核对分母用的是原始报名人数还是确认出席人数。',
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
    template,
    article,
    use: template.use,
    path: examples.path + '/' + sample.slug,
  }
})

export type Sample = (typeof samples)[number]

export const developer = samples.find(
  (item) => item.slug === 'frontend-developer',
)!
