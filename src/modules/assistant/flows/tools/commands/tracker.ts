import { z } from 'zod'
import {
  isWorkflowWrite,
  workflowRevision,
  type CreateJobInput,
} from '@/modules/tracker/contracts/commands'
import {
  decideJobTransition,
  startJobWorkflow,
} from '@/modules/tracker/domain/process/workflow'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { STATUS_LABELS as labels } from '@/modules/tracker/domain/process/status'
import { captureJobActions } from '../job-actions'
import { requestConfirm } from '@/modules/assistant/flows/confirmation'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'

registerTool({
  name: 'list_jobs',
  description:
    '列出当前用户求职看板里的所有职位（公司、岗位、状态、城市等）。当用户问投了哪些公司、看板情况、求职进度时使用。',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async () => {
    const jobsPort = captureJobActions()

    try {
      const jobs = await jobsPort.list()

      jobsPort.assertCurrent()

      return {
        count: jobs.length,
        jobs: jobs.map((j) => ({
          id: j.id,
          company: j.company,
          position: j.position,
          status: j.status,
          location: j.location,
          salary: j.salary,
          nextAction: j.next_action,
          archived: j.archived,
        })),
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : '读取看板失败' }
    }
  },
})

registerTool({
  name: 'get_job',
  description:
    '读取某个职位的完整详情（阶段、面试轮次、活动记录、联系人等）。jobId 从 list_jobs 获得。',
  parameters: {
    type: 'object',
    properties: { jobId: { type: 'string', description: '职位 id' } },
    required: ['jobId'],
    additionalProperties: false,
  },
  mode: 'read',
  policy: { scope: 'account', confirmation: 'none' },
  execute: async (args) => {
    const jobsPort = captureJobActions()

    try {
      const job = await jobsPort.read(String(args.jobId))

      jobsPort.assertCurrent()

      return job ?? { error: '未找到该职位' }
    } catch (error) {
      return { error: error instanceof Error ? error.message : '读取职位失败' }
    }
  },
})

const STATUS_LABELS: Record<string, string> = labels

// 看板职位字段 → 中文标签（用于变更记录里生成统一的红绿 diff）
const JOB_FIELD_LABELS: Record<string, string> = {
  company: '公司',
  position: '岗位',
  status: '状态',
  next_action: '下一步',
  next_action_date: '跟进日期',
  location: '城市',
  salary: '薪资',
}

function formatJobField(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (key === 'status') return STATUS_LABELS[String(value)] ?? String(value)

  return String(value)
}

function jobFieldLine(key: string, value: unknown): string {
  return `${JOB_FIELD_LABELS[key] ?? key}：${formatJobField(key, value)}`
}

const nullableText = z.string().trim().nullable()

const jobUpdate = z
  .strictObject({
    status: z.enum(Object.keys(labels) as ApplicationStatus[]),
    next_action: nullableText,
    next_action_date: z.iso.date().nullable(),
    position: z.string().trim().min(1),
    location: z.string().trim(),
    salary: nullableText,
    archived: z.boolean(),
    job_url: z.url({ protocol: /^https?$/ }).nullable(),
    source: nullableText,
    jd_text: nullableText,
    recruitment_batch: nullableText,
  })
  .partial()

registerTool({
  name: 'update_job',
  description:
    '修改某个看板职位的字段（如 status 状态、next_action 下一步、location 城市、salary 薪资等，笔记请在求职跟进中添加）。status 可选：saved/applied/assessment/screen/written/interview/offer/rejected。此操作需用户确认。',
  parameters: {
    type: 'object',
    properties: {
      jobId: { type: 'string', description: '职位 id' },
      patch: z.toJSONSchema(jobUpdate, { target: 'draft-7' }),
    },
    required: ['jobId', 'patch'],
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'account', confirmation: 'required' },
  execute: async (args, context) => {
    const jobsPort = captureJobActions()
    const jobId = String(args.jobId)

    if (
      !args.patch ||
      typeof args.patch !== 'object' ||
      Array.isArray(args.patch)
    )
      return { error: '请提供要更新的职位字段' }

    const parsed = jobUpdate.safeParse(args.patch)

    if (!parsed.success || !Object.keys(parsed.data).length)
      return {
        error: '请提供有效的职位字段。阶段、面试轮次和笔记请在求职跟进里编辑。',
      }

    const patch = parsed.data

    const job = await jobsPort.read(jobId)

    jobsPort.assertCurrent()

    if (!job) return { error: '未找到该职位' }

    const isWorkflow = isWorkflowWrite(patch)

    if (
      isWorkflow &&
      Object.keys(patch).some(
        (field) =>
          !['status', 'next_action', 'next_action_date'].includes(field),
      )
    )
      return { error: '岗位进度和跟进安排请与其他职位信息分开修改' }
    if (patch.status !== undefined) {
      // 只有求职跟进页面有投递和恢复表单，助手不能等待未挂载的弹窗。
      const transition = decideJobTransition(job, patch.status)

      if (transition.kind !== 'change')
        return {
          error:
            transition.kind === 'record-submission'
              ? '请在求职跟进里先记录投递。'
              : '请在求职跟进里选择恢复日期和阶段。',
        }
    }

    const expectedRevision = isWorkflow ? workflowRevision(job) : undefined
    const summaryParts: string[] = []

    if (patch.status)
      summaryParts.push(
        `状态 → ${STATUS_LABELS[String(patch.status)] ?? patch.status}`,
      )
    if (patch.next_action) summaryParts.push(`下一步 → ${patch.next_action}`)

    const otherKeys = Object.keys(patch).filter(
      (k) => k !== 'status' && k !== 'next_action',
    )

    if (otherKeys.length) summaryParts.push(`更新字段：${otherKeys.join(', ')}`)

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'update_job',
        preview: {
          kind: 'job-update',
          title: `修改职位【${job.company} · ${job.position}】`,
          summary: summaryParts.join('；') || '更新职位信息',
        },
        apply: async () => {
          jobsPort.assertCurrent()

          const { status, ...fields } = patch

          await jobsPort.update(job, status, fields, expectedRevision)

          // 生成统一的红绿 diff：逐字段对比旧值 → 新值
          const keys = Object.keys(patch)

          const before = keys
            .map((k) =>
              jobFieldLine(k, (job as unknown as Record<string, unknown>)[k]),
            )
            .join('\n')

          const after = Object.entries(patch)
            .map(([k, v]) => jobFieldLine(k, v))
            .join('\n')

          return { ok: true, jobId, before, after }
        },
      },
      context?.signal,
    )
  },
})

registerTool({
  name: 'create_job',
  description:
    '在求职看板新增一个职位。data 至少包含 company（公司）、position（岗位）。此操作需用户确认。',
  parameters: {
    type: 'object',
    properties: {
      data: {
        type: 'object',
        description:
          '职位数据（company/position 必填，可含 location/salary/status 等）',
      },
    },
    required: ['data'],
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'account', confirmation: 'required' },
  execute: async (args, context) => {
    const jobsPort = captureJobActions()
    const data = (args.data ?? {}) as Record<string, unknown>

    const text = (field: string) => {
      const value = data[field]

      return typeof value === 'string' ? value.trim() || null : null
    }

    const company = text('company')
    const position = text('position')

    if (!company || !position)
      return { error: '新增职位至少需要 company（公司）和 position（岗位）' }

    const status = data.status ?? 'saved'

    if (typeof status !== 'string' || !Object.hasOwn(labels, status))
      return { error: '无效的职位状态' }
    if (
      [
        'activities',
        'stage_details',
        'interview_sub_stages',
        'workflow_revision',
        'workflowLoaded',
      ].some((field) => field in data)
    )
      return { error: '新增职位时不能指定阶段详情、面试轮次或活动记录' }

    const initial = startJobWorkflow(status as ApplicationStatus)

    const title = `${company} · ${position}`

    const input: CreateJobInput = {
      company,
      position,
      tracker_company_id: text('tracker_company_id'),
      recruitment_batch: text('recruitment_batch'),
      referred_from_job_id: text('referred_from_job_id'),
      resume_id: text('resume_id'),
      company_logo: text('company_logo'),
      location: text('location') ?? '',
      salary: text('salary'),
      job_url: text('job_url'),
      jd_text: text('jd_text'),
      source: text('source'),
      ...initial.workflow,
      archived: false,
      next_action: null,
      next_action_date: null,
      contacts: [],
    }

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'create_job',
        preview: {
          kind: 'job-create',
          title: '新增职位',
          summary: initial.needsSubmission
            ? `${title}。先保存岗位，投递需到求职跟进里另行记录。`
            : title,
        },
        apply: async () => {
          jobsPort.assertCurrent()

          const created = await jobsPort.create(input)

          // 新增：before 为空，after 为新职位内容，统一走红绿 diff（整体新增为绿色）
          const after = Object.entries(created)
            .filter(
              ([k, value]) =>
                k in data && k in JOB_FIELD_LABELS && formatJobField(k, value),
            )
            .map(([k, value]) => jobFieldLine(k, value))
            .join('\n')

          return {
            ok: true,
            id: created.id,
            before: '',
            after,
            ...(initial.needsSubmission ? { needsSubmission: true } : {}),
          }
        },
      },
      context?.signal,
    )
  },
})
