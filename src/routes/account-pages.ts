import { paths } from './policy'

export const ACCOUNT_PAGES: Record<
  string,
  { title: string; description: string }
> = {
  [paths.tracker]: {
    title: '登录后管理求职进展',
    description: '记录投递职位、跟进面试进度，并同步你的求职记录。',
  },
  [paths.share]: {
    title: '登录后管理分享链接',
    description: '创建和管理简历分享链接，查看访问记录与分享状态。',
  },
  [paths.history]: {
    title: '登录后查看历史版本',
    description: '查看云端简历的版本记录，对比修改并恢复历史内容。',
  },
  [paths.experience]: {
    title: '登录后管理职业档案',
    description: '保存职业背景、工作经历和项目资料',
  },
  [paths.assistant]: {
    title: '登录后使用 AI 助手',
    description: '与 AI 助手一起完善简历、管理求职进展，并保存对话记录。',
  },
  [paths.optimize]: {
    title: '登录后优化简历',
    description: '选择简历进行 ATS 检测，获取优化建议并保存分析报告。',
  },
}
