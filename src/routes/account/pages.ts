import { paths } from '../policy'

export interface AccountPage {
  illustration:
    | 'tracker'
    | 'share'
    | 'history'
    | 'experience'
    | 'assistant'
    | 'optimize'
  title: string
  action: string
}

export const ACCOUNT_PAGES: Record<string, AccountPage> = {
  [paths.tracker]: {
    illustration: 'tracker',
    title: '求职跟进',
    action: '登录查看进度',
  },
  [paths.share]: {
    illustration: 'share',
    title: '分享管理',
    action: '登录管理链接',
  },
  [paths.history]: {
    illustration: 'history',
    title: '历史版本',
    action: '登录查看版本',
  },
  [paths.experience]: {
    illustration: 'experience',
    title: '职业档案',
    action: '登录整理档案',
  },
  [paths.assistant]: {
    illustration: 'assistant',
    title: 'AI 助手',
    action: '登录开始对话',
  },
  [paths.optimize]: {
    illustration: 'optimize',
    title: '简历优化',
    action: '登录检查简历',
  },
}
