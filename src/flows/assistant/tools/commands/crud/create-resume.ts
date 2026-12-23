import { loadTemplateDefaults } from '@/composition/template/lazy-defaults'
import { createNewResume } from '@/composition/resume/content/create'
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { captureResumeAccount, openDocument } from '../../document-actions'
import { requestConfirm } from '@/flows/assistant/confirmation'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'
import {
  RESUME_TYPES,
  captureResumeBinding,
  normalizeResumeType,
  pickSectionColumns,
} from './resume-context'

registerTool({
  name: 'create_resume',
  description: `新建一份完整简历。display_name 必填（简历名称）；type 可选（default/modern/simple）；sections 可选，为各模块初始内容对象，键可含：${FORM_DATA_KEYS.join(', ')}。留空则创建空白简历。创建后会自动在编辑器打开。此操作需用户确认。`,
  parameters: {
    type: 'object',
    properties: {
      display_name: { type: 'string', description: '简历名称' },
      description: { type: 'string', description: '简历描述（可选）' },
      type: {
        type: 'string',
        enum: RESUME_TYPES,
        description: '兼容类型值（可选，默认 default；均使用默认模板呈现）',
      },
      sections: {
        type: 'object',
        description: `各模块初始内容（可选）。键可含：${FORM_DATA_KEYS.join(', ')}`,
      },
    },
    required: ['display_name'],
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'account', confirmation: 'required' },
  execute: async (args, context) => {
    const displayName = String(args.display_name ?? '').trim()
    const { ownerId, current: sameAccount } = captureResumeAccount()

    const bind = captureResumeBinding(context?.target)

    if (!displayName) return { error: '新建简历需要 display_name（简历名称）' }
    if (!ownerId) return { error: '请先登录后创建简历。' }

    const type = normalizeResumeType(args.type)
    const sectionColumns = pickSectionColumns(args.sections)
    const filledKeys = Object.keys(sectionColumns)

    const summary = filledKeys.length
      ? `「${displayName}」（${type}），预填模块：${filledKeys.join('、')}`
      : `「${displayName}」（${type}），空白简历`

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'create_resume',
        preview: {
          kind: 'resume-create',
          title: '新建简历',
          summary,
        },
        apply: async () => {
          if (!sameAccount())
            throw new Error('登录账号已改变，请重新确认创建简历')

          const { resume_id: resumeId } = await createNewResume(
            loadTemplateDefaults,
            {
              display_name: displayName,
              description: args.description
                ? String(args.description)
                : undefined,
            },
            type,
            { expectedOwner: ownerId, sections: sectionColumns },
          )

          if (!sameAccount())
            return {
              ok: true,
              resumeId,
              opened: false,
              before: '',
              after: `名称：${displayName}`,
              message: '简历已在原账户创建。登录状态已改变，未切换当前简历。',
            }

          let opened = false

          try {
            opened =
              !context?.signal?.aborted &&
              (await bind(resumeId)) &&
              !context?.signal?.aborted

            if (opened) openDocument(resumeId, type)
          } catch {
            return {
              ok: true,
              resumeId,
              opened: false,
              before: '',
              after: `名称：${displayName}`,
              message:
                '简历已创建，但未能确认会话切换。请在简历库中打开，勿重复创建。',
            }
          }

          // 统一红绿 diff：新建 → before 为空，after 为简历名称/描述
          const afterLines = [`名称：${displayName}`]

          if (args.description)
            afterLines.push(`描述：${String(args.description)}`)
          if (filledKeys.length)
            afterLines.push(`预填模块：${filledKeys.join('、')}`)

          return {
            ok: true,
            resumeId,
            opened,
            before: '',
            after: afterLines.join('\n'),
          }
        },
      },
      context?.signal,
    )
  },
})
