import type { AgentTool } from '@/modules/assistant/application/agent/tool-registry'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import { getAtsFromUserId } from '@/modules/optimization/adapters/reports-service'
import { listResumeHistoryVersionSummaries } from '@/modules/resume/adapters/history/queries/versions'

export const atsReports: AgentTool = {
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
      const records = await getAtsFromUserId(resumeId ?? undefined)

      if (!records || records.length === 0)
        return { message: '该简历还没有 ATS 评估记录' }

      return { count: records.length, records }
    } catch (error) {
      return { error: error instanceof Error ? error.message : '读取 ATS 失败' }
    }
  },
}

export const variantTree: AgentTool = {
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
}

export const resumeVersions: AgentTool = {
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
      const versions = await listResumeHistoryVersionSummaries(
        resumeId ?? undefined,
      )

      return { count: versions.length, versions }
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取历史版本失败',
      }
    }
  },
}
