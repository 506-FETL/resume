import type { AgentTool } from '@/modules/assistant/application/agent/tool-registry'
import { resumeTemplateSource } from '@/modules/template/adapters/source'

export const templates: AgentTool = {
  name: 'list_templates',
  description:
    '分页列出可选的正式简历模板，每页最多 12 项，nextOffset 可用于下一页。',
  parameters: {
    type: 'object',
    properties: {
      offset: {
        type: 'integer',
        minimum: 0,
        description: '分页偏移，首次为 0',
      },
    },
    additionalProperties: false,
  },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async (args) => {
    try {
      const page = await resumeTemplateSource.listTemplatePage({
        offset: typeof args.offset === 'number' ? args.offset : 0,
      })

      const list = page.items

      return {
        count: list.length,
        nextOffset: page.nextOffset,
        templates: list.map((t) => ({
          id: t.templateId,
          version: t.currentVersion,
          name: t.name,
          description: t.description,
        })),
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : '读取模板失败' }
    }
  },
}
