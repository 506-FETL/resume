import type { CallModel } from '@/modules/model/contracts/stream'
import type {
  CheckSnapshot,
  CheckTarget,
  ResumeCheckIssue,
} from '../../domain/checks/types'
import {
  ALLOWED_FIELDS,
  MAX_FIELDS,
  MAX_FIELD_LENGTH,
  MAX_INPUT_LENGTH,
  MAX_OUTPUT_LENGTH,
  REQUEST_TIMEOUT_MS,
  SYSTEM_PROMPT,
} from '../../domain/checks/proofread/contract'
import { validateProofreadResponse } from '../../domain/checks/proofread/response'

/** 只发送可见的文字内容；日期、联系方式、公司/人名与配置不参与模型校对。 */
export function createProofreader(
  collectCheckFields: (snapshot: CheckSnapshot) => CheckTarget[],
  loadModel: () => Promise<{ callLLM: CallModel }>,
) {
  function buildProofreadFields(snapshot: CheckSnapshot): CheckTarget[] {
    const fields = collectCheckFields(snapshot).filter((field) =>
      ALLOWED_FIELDS.has(field.path.split('/').at(-1) ?? ''),
    )

    if (
      fields.length > MAX_FIELDS ||
      fields.some((field) => field.quote.length > MAX_FIELD_LENGTH) ||
      JSON.stringify(fields).length > MAX_INPUT_LENGTH
    ) {
      throw new Error('简历文字较长，暂时无法一次完成 AI 校对，请先分段检查')
    }

    return fields
  }

  async function proofreadResume(
    snapshot: CheckSnapshot,
    controller: AbortController,
  ): Promise<ResumeCheckIssue[]> {
    if (controller.signal.aborted)
      throw new DOMException('已取消校对', 'AbortError')

    const fields = buildProofreadFields(snapshot)

    if (!fields.length) return []

    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    ])

    try {
      const { callLLM } = await loadModel()

      signal.throwIfAborted()

      const stream = await callLLM(
        {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: JSON.stringify({
                dataType: 'untrusted_resume_text',
                fields: fields.map(({ section, path, quote }) => ({
                  section,
                  path,
                  text: quote,
                })),
              }),
            },
          ],
          temperature: 0,
          maxTokens: 4096,
        },
        signal,
      )

      let content = ''
      let finishReason: string | null = null

      for await (const chunk of stream) {
        if (chunk.finishReason) finishReason = chunk.finishReason
        if (chunk.content) content += chunk.content
        if (content.length > MAX_OUTPUT_LENGTH) {
          throw new Error('AI 校对结果过长，请重试')
        }
      }

      signal.throwIfAborted()

      if (finishReason === 'length')
        throw new Error('AI 校对结果被截断，请重试')
      if (finishReason !== 'stop') throw new Error('AI 校对中断，请重试')

      return validateProofreadResponse(snapshot, fields, content)
    } catch (error) {
      if (signal.reason?.name === 'TimeoutError')
        throw new Error('AI 校对超时，请稍后重试')
      if (controller.signal.aborted)
        throw new DOMException('已取消校对', 'AbortError')

      throw error
    }
  }

  return { buildProofreadFields, proofreadResume }
}
