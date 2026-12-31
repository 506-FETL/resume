import type { AgentTool } from '@/modules/assistant/application/agent/tool-registry'
import { getUserProfile } from '@/modules/identity/adapters/profile-service'

export const currentTime: AgentTool = {
  name: 'get_current_time',
  description: '获取当前日期和时间（用户本地时区）。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  mode: 'read',
  policy: { scope: 'builtin', confirmation: 'none' },
  execute: async () => ({ now: new Date().toLocaleString('zh-CN') }),
}

export const userProfile: AgentTool = {
  name: 'get_user_profile',
  description: '获取当前用户的昵称、头像和资料更新时间。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async () => {
    try {
      return await getUserProfile()
    } catch {
      return { error: '读取用户资料失败' }
    }
  },
}
