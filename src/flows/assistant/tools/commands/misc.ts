import { isOfflineResumeId } from '@/modules/resume/adapters/indexeddb'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import { fetchVariantTree } from '@/modules/optimization/adapters/variant'
import { getAtsFromUserId } from '@/modules/optimization/adapters/ats'
import { listResumeHistoryVersionSummaries } from '@/modules/resume/adapters/supabase'
import { getUserProfile } from '@/modules/identity/adapters/supabase'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'

registerTool({
  name: 'get_current_time',
  description: '获取当前日期和时间（用户本地时区）。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  mode: 'read',
  policy: { scope: 'builtin', confirmation: 'none' },
  execute: async () => ({ now: new Date().toLocaleString('zh-CN') }),
})

registerTool({
  name: 'get_user_profile',
  description: '获取当前登录用户的资料（昵称、邮箱等）。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async () => {
    try {
      return (await getUserProfile()) ?? { message: '无用户资料' }
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取用户资料失败',
      }
    }
  },
})

registerTool({
  name: 'get_ats',
  description:
    '获取指定简历的 ATS 评分与优化建议。resumeId 从 list_resumes 获得；不传则返回全部 ATS 记录。',
  parameters: {
    type: 'object',
    properties: {
      resumeId: { type: 'string', description: '简历 resume_id（可选）' },
    },
    additionalProperties: false,
  },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async (args) => {
    const resumeId = typeof args.resumeId === 'string' ? args.resumeId : null

    if (resumeId && isOfflineResumeId(resumeId))
      return { error: '本地简历暂不支持 ATS 评估记录，请先同步到云端。' }

    try {
      const all = (await getAtsFromUserId(
        resumeId ?? undefined,
      )) as unknown as Array<Record<string, unknown>>

      const filtered = all

      if (!filtered || filtered.length === 0)
        return { message: '该简历还没有 ATS 评估记录' }

      return { count: filtered.length, records: filtered }
    } catch (error) {
      return { error: error instanceof Error ? error.message : '读取 ATS 失败' }
    }
  },
})

registerTool({
  name: 'get_variant_tree',
  description:
    '获取某份简历的 JD 派生血缘树（原始简历与其针对不同岗位的派生版本）。resumeId 从 list_resumes 获得。',
  parameters: {
    type: 'object',
    properties: { resumeId: { type: 'string', description: '简历 resume_id' } },
    required: ['resumeId'],
    additionalProperties: false,
  },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async (args) => {
    const resumeId = String(args.resumeId)

    if (isOfflineResumeId(resumeId))
      return { error: '本地简历暂不支持派生血缘，请先同步到云端。' }

    try {
      return await fetchVariantTree(resumeId)
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取派生血缘失败',
      }
    }
  },
})

registerTool({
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
})

registerTool({
  name: 'list_resume_versions',
  description:
    '列出指定简历的历史版本摘要。resumeId 从 list_resumes 获得；不传返回全部。',
  parameters: {
    type: 'object',
    properties: {
      resumeId: { type: 'string', description: '简历 resume_id（可选）' },
    },
    additionalProperties: false,
  },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async (args) => {
    const resumeId = typeof args.resumeId === 'string' ? args.resumeId : null

    if (resumeId && isOfflineResumeId(resumeId))
      return { error: '本地简历暂不支持历史版本，请先同步到云端。' }

    try {
      const all = (await listResumeHistoryVersionSummaries(
        resumeId ?? undefined,
      )) as unknown as Array<Record<string, unknown>>

      const filtered = all

      return { count: filtered.length, versions: filtered }
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取历史版本失败',
      }
    }
  },
})
