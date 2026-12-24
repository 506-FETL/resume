import type { AtsAssessmentInput } from '../domain/ats/types.ts'
import type { ResumeSchema } from '../../resume/contracts/schema/form'
import type { RewriteRequestArgs } from '@/modules/optimization/contracts/rewrite-request'
import type { EditableResumeView } from '@/modules/optimization/domain/variant/types'
import { serializeAiToolValue } from '@/modules/model/contracts/serialize-tool-value'
import type {
  StreamStructuredJson,
  StreamUpdate,
  StructuredModelRequest,
} from '@/modules/model/contracts/stream'
import {
  buildJdParsePrompt,
  buildJdRewritePrompt,
  JD_VARIANT_PARSE_TEMPERATURE,
  JD_VARIANT_REWRITE_TEMPERATURE,
} from './prompts/jd-variant'
import { createJobDescriptionAnalysisPrompt } from './prompts/job-description'
import { buildOptimizePrompt } from './prompts/optimize'
import { buildRewritePrompt, REWRITE_TEMPERATURE } from './prompts/rewrite'

export function createStructuredRequests(
  streamStructuredJson: StreamStructuredJson,
  now: () => string,
) {
  async function runAtsStructured(
    assessmentInput: AtsAssessmentInput,
    onUpdate?: (data: StreamUpdate) => void,
    options?: { throttleMs?: number },
  ) {
    const promptText = buildOptimizePrompt(assessmentInput, now())

    const req: StructuredModelRequest = {
      messages: [
        {
          role: 'system',
          content:
            '你是 ATS 简历评估引擎。请先综合判断本次真实内容的适用性与证据强度，再只输出符合约定的评估 JSON；未提供的可选模板模块不得扣分。',
        },
        { role: 'user', content: promptText },
      ],
      // 思考模式用于先判断候选人画像、模块适用性与跨模块证据，再生成结构化报告。
      // 显式使用 low 保留判断过程，避免默认 high 的长推理耗尽代理运行时间。
      maxTokens: 16384,
      reasoning: 'low',
      // 标记本次调用为 ATS 用途（服务端据系统提示词权威判定 cost，此字段仅作辅助/日志）。
      action: 'ats',
    }

    return await streamStructuredJson(req, onUpdate, {
      ...options,
      requireComplete: true,
    })
  }

  async function runBulletRewrite(
    args: RewriteRequestArgs,
    onUpdate?: (data: StreamUpdate) => void,
    options?: { throttleMs?: number; abortController?: AbortController },
  ) {
    const promptText = buildRewritePrompt(args)

    const req: StructuredModelRequest = {
      messages: [
        {
          role: 'system',
          content:
            '你是一个简历内容改写引擎。你只输出严格符合契约的 JSON，禁止输出任何额外文本。',
        },
        { role: 'user', content: promptText },
      ],
      temperature: REWRITE_TEMPERATURE,
    }

    return await streamStructuredJson(req, onUpdate, {
      ...options,
      requireComplete: true,
    })
  }

  async function runJobDescriptionStructured(
    resumeConfig: Partial<
      Record<Exclude<keyof ResumeSchema, 'basics'>, string[]>
    >,
    jobDescription: string,
    onUpdate?: (data: StreamUpdate) => void,
    options?: { throttleMs?: number },
  ) {
    const promptText = createJobDescriptionAnalysisPrompt(
      serializeAiToolValue(resumeConfig),
      jobDescription,
    )

    const req: StructuredModelRequest = {
      messages: [
        {
          role: 'system',
          content:
            '你是一个职位描述匹配分析引擎。你会同时收到当前简历 JSON 和岗位描述文本。你的任务是只根据输入内容，输出一份严格符合约定结构的职位匹配分析 JSON。',
        },
        { role: 'user', content: promptText },
      ],
    }

    return streamStructuredJson(req, onUpdate, {
      ...options,
      requireComplete: true,
    })
  }

  async function runJdVariantParse(
    jdText: string,
    onUpdate?: (data: StreamUpdate) => void,
    options?: { throttleMs?: number; abortController?: AbortController },
  ) {
    const { system, user } = buildJdParsePrompt(jdText)

    const req: StructuredModelRequest = {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: JD_VARIANT_PARSE_TEMPERATURE,
    }

    return await streamStructuredJson(req, onUpdate, {
      ...options,
      requireComplete: true,
    })
  }

  async function runJdVariantRewrite(
    args: {
      resumeJson: EditableResumeView
      jdText: string
      keywords: readonly string[]
    },
    onUpdate?: (data: StreamUpdate) => void,
    options?: { throttleMs?: number; abortController?: AbortController },
  ) {
    const { system, user } = buildJdRewritePrompt(args)

    const req: StructuredModelRequest = {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: JD_VARIANT_REWRITE_TEMPERATURE,
    }

    return await streamStructuredJson(req, onUpdate, {
      ...options,
      requireComplete: true,
    })
  }

  return {
    runAtsStructured,
    runBulletRewrite,
    runJobDescriptionStructured,
    runJdVariantParse,
    runJdVariantRewrite,
  }
}
