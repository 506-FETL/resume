import { backgroundFailure } from '@/lib/diagnostics'
import { loadTemplateDefaults } from '@/modules/template/application/lazy-defaults'
import { createNewResume } from '@/modules/resume/adapters/supabase/form'
import { findPreparedCloudResume } from '@/modules/resume/adapters/supabase/create-snapshot'
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { captureResumeAccount, openDocument } from '../../document-actions'
import { requestConfirm } from '@/modules/assistant/flows/confirmation'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'
import { parseAssistantSection } from '@/modules/resume/contracts/schema/assistant-section'
import { activeConversationId } from '@/modules/assistant/flows/active-resume'
import { SECTION_LABELS } from '../section-labels'
import { captureResumeBinding } from './resume-context'

registerTool({
  name: 'create_resume',
  description: `新建一份完整简历。display_name 必填（简历名称），采用默认模板。sections 可选，为各模块初始内容对象，键可含：${FORM_DATA_KEYS.join(', ')}。留空则创建空白简历。创建后会自动在编辑器打开。此操作需用户确认。`,
  parameters: {
    type: 'object',
    properties: {
      display_name: { type: 'string', description: '简历名称' },
      description: { type: 'string', description: '简历描述（可选）' },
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
    const displayName =
      typeof args.display_name === 'string' ? args.display_name.trim() : ''

    if (args.description !== undefined && typeof args.description !== 'string')
      return { error: '请用文字填写简历描述。' }

    const { ownerId, current: sameAccount } = captureResumeAccount()

    const bind = captureResumeBinding(context?.target)

    if (!displayName) return { error: '新建简历需要 display_name（简历名称）' }
    if (!ownerId) return { error: '请先登录后创建简历。' }

    const type = 'default'
    const sectionColumns: Record<string, unknown> = {}

    if (args.sections !== undefined) {
      if (
        !args.sections ||
        typeof args.sections !== 'object' ||
        Array.isArray(args.sections)
      )
        return { error: '请按栏目提供简历内容' }

      for (const [name, input] of Object.entries(args.sections)) {
        const key = FORM_DATA_KEYS.find((item) => item === name)

        if (!key) return { error: '简历包含未知栏目，请核对栏目名称' }

        const parsed = parseAssistantSection(key, input)

        if ('error' in parsed) return parsed

        sectionColumns[key] = parsed.data
      }
    }

    const conversation =
      context?.target?.conversationId ?? activeConversationId()

    const key = JSON.stringify(['assistant-create', ownerId, conversation])
    const storage = globalThis.localStorage
    const prior = storage?.getItem(key)

    const filledSections = Object.keys(sectionColumns).map(
      (key) => SECTION_LABELS[key],
    )

    const summary = filledSections.length
      ? `「${displayName}」，预填${filledSections.join('、')}`
      : `「${displayName}」，空白简历`

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'create_resume',
        preview: {
          kind: prior ? 'resume-recovery' : 'resume-create',
          title: prior ? '核实上次创建结果' : '新建简历',
          summary: prior ? '另建' + summary : summary,
        },
        apply: async ({ createAnother }) => {
          if (!sameAccount())
            throw new Error('登录账号已改变，请重新确认创建简历')

          if (storage?.getItem(key) !== prior)
            throw new Error('创建记录已变化，请重新确认。')

          // 确认卡每次有自己的 ID。只有用户选择另建，才用新目标替换未决目标。
          const verifyOnly = prior && !createAnother
          const operationId = verifyOnly ? prior : crypto.randomUUID()

          const inspect = async () =>
            findPreparedCloudResume({
              mode: 'cloud',
              ownerId,
              operationId,
              resumeId: operationId,
            })

          const clear = () => {
            if (storage?.getItem(key) === operationId) storage.removeItem(key)
          }

          if (verifyOnly) {
            const existing = await inspect()

            if (!sameAccount())
              throw new Error('登录账号已改变，请使用原账号核实。')

            if (existing?.resume_id !== operationId)
              return { error: '暂未查到上次创建的简历，稍后可继续核实。' }

            clear()

            return {
              ok: true,
              resumeId: existing.resume_id,
              opened: false,
              message: '已找到上次创建的简历，请在简历库中打开。',
            }
          }

          storage?.setItem(key, operationId)

          let resumeId: string

          try {
            const created = await createNewResume(
              loadTemplateDefaults,
              {
                display_name: displayName,
                description: args.description
                  ? String(args.description)
                  : undefined,
              },
              type,
              { expectedOwner: ownerId, sections: sectionColumns, operationId },
            )

            resumeId = created.resume_id
          } catch (cause) {
            const existing = await inspect().catch(backgroundFailure.request)

            if (existing?.resume_id !== operationId) {
              // 请求超时时首次查询可能早于事务提交，下一次确认仍只核实原目标。
              throw new Error('无法确认简历是否已创建，请先核对简历库。', {
                cause,
              })
            }

            resumeId = existing.resume_id
          }

          clear()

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
          if (filledSections.length)
            afterLines.push(`预填${filledSections.join('、')}`)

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
