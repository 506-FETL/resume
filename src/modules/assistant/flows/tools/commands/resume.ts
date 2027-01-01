import isEqual from 'es-toolkit/compat/isEqual'
import { recordAppliedAiEvidence } from '@/modules/optimization/adapters/evidence-service'
import { accountIdentity } from '@/modules/identity/store/account'
import { applyResumeFieldToDocument } from '@/modules/resume/store'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import {
  getAccessibleResumeById,
  getAccessibleResumeSection,
  listAccessibleResumes,
} from '@/modules/resume/flows/access'
import { parseAssistantSection } from '@/modules/resume/contracts/schema/assistant-section'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import {
  FORM_DATA_KEYS,
  SECTION_LABELS,
} from '@/modules/resume/contracts/fields'
import { requestConfirm } from '@/modules/assistant/flows/confirmation'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'

registerTool({
  name: 'list_resumes',
  description:
    '列出当前用户可访问的所有本地和云端简历（名称、类型、存储位置、派生状态）。当用户问有哪些简历、想对比/选择简历时使用。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async () => {
    try {
      const rows = await listAccessibleResumes()

      if (rows.length === 0) return { count: 0, message: '用户还没有任何简历' }

      return {
        count: rows.length,
        resumes: rows.map((r) => ({
          resumeId: r.resume_id,
          name: r.display_name ?? '未命名',
          type: r.type ?? 'unknown',
          storage: r.storage,
          derivedStatus: r.derived_status ?? null,
        })),
      }
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取简历列表失败',
      }
    }
  },
})

registerTool({
  name: 'get_resume_detail',
  description:
    '读取指定简历的完整内容（基本信息、工作/项目/实习/校园经历、技能、教育、自我评价等所有模块）。对比简历、评价简历、按简历回答时必须先调用它获取内容。resumeId 从 list_resumes 获得。',
  parameters: {
    type: 'object',
    properties: {
      resumeId: { type: 'string', description: '简历的 resume_id' },
    },
    required: ['resumeId'],
    additionalProperties: false,
  },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async (args) => {
    try {
      const resume = await getAccessibleResumeById(String(args.resumeId))

      // 旧简历可能没有条目编号。与写入时使用同一套编号和顺序。
      for (const key of FORM_DATA_KEYS)
        if (resume[key]) resume[key] = normalizeResumeSection(key, resume[key])

      return resume
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取简历内容失败',
      }
    }
  },
})

registerTool({
  name: 'update_current_resume_field',
  description: `修改「本对话正在操作」的简历的某个模块内容。仅当本对话已用 open_resume/create_resume 绑定某份简历时可用。sectionKey 可选值：${FORM_DATA_KEYS.join(', ')}。value 为该模块的新内容对象，其字段结构必须严格匹配 system 中「简历模块字段结构」的说明（特别注意：列表字段是对象数组而非字符串数组；时间字段是长度为 2 的字符串数组；enum 只能取给定值）。此操作需用户确认。`,
  parameters: {
    type: 'object',
    properties: {
      sectionKey: {
        type: 'string',
        enum: [...FORM_DATA_KEYS],
        description: '要修改的简历模块键',
      },
      value: { type: 'object', description: '该模块的新内容（对象）' },
    },
    required: ['sectionKey', 'value'],
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'target-resume', confirmation: 'required' },
  execute: async (args, context) => {
    const currentId = context?.target
      ? context.target.resumeId
      : resolveActiveResumeId()

    const ownerId =
      context?.target?.ownerId ?? accountIdentity.getState().userId

    if (!currentId)
      return {
        error:
          '当前对话还没有绑定简历。请先在本对话里用 open_resume 打开要修改的简历，再让我修改。',
      }

    const sectionKey = String(
      args.sectionKey,
    ) as (typeof FORM_DATA_KEYS)[number]

    if (!FORM_DATA_KEYS.includes(sectionKey))
      return { error: `无效的模块键：${sectionKey}` }

    // 助手页未必挂载编辑器，必须直接读取目标数据源，不能用共享 store 的默认表单作为修改基线。
    let current: Record<string, unknown>

    try {
      current = await getAccessibleResumeSection(currentId, sectionKey)
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : '读取当前简历失败',
      }
    }

    const parsed = parseAssistantSection(
      sectionKey,
      args.value,
      current[sectionKey],
    )

    if ('error' in parsed) return parsed

    const { before, data: after } = parsed

    if (isEqual(before, after))
      return { ok: true, resumeId: currentId, message: '内容未变化' }

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'update_current_resume_field',
        preview: {
          kind: 'resume-field',
          title: `修改【${SECTION_LABELS[sectionKey]}】`,
          sectionKey,
          before,
          after,
        },
        apply: async () => {
          await applyResumeFieldToDocument(currentId, sectionKey, {
            expected: before,
            next: after,
          })

          await recordAppliedAiEvidence(
            currentId,
            ownerId,
            sectionKey,
            after,
            before,
          )

          return { ok: true, resumeId: currentId, sectionKey, before, after }
        },
      },
      context?.signal,
    )
  },
})
