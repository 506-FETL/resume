import { resumeChanges } from '@/modules/resume/application/changes'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { ResumeLabel } from '../../contracts/label'
import type { TransferInsertStage } from '../../contracts/offline-record'
import { TransferConflict, TransferRejected } from '../../domain/transfer'
import {
  DEFAULT_ORDER,
  FORM_DATA_KEYS,
} from '@/modules/resume/contracts/fields'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import type { ResumeAppearanceConfig } from '../../contracts/schema/config/appearance'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import {
  RENDER_FIELDS,
  RESUME_PERSISTED_FIELDS,
} from '../../contracts/persisted-fields'
import { migrateOrder } from '../../contracts/schema/legacy-fields'
import type { VariantPersistedFields } from '../../contracts/schema/variant/types'
import { stableSerialize } from '../../domain/history/snapshot'

type OfflineUploadInfo = {
  display_name: string
  description?: string
} & Partial<VariantPersistedFields>

type SyncUpload = {
  resumeId: string
  expectedOwner: string
  requireExisting?: boolean
  recordInsert?: (stage: TransferInsertStage) => Promise<void>
  assertCurrent?: () => void
}

type AnalysisUpload = { forAnalysis: true; expectedOwner: string }

const transferColumns = [
  'resume_id',
  'user_id',
  'display_name',
  'description',
  ...RESUME_PERSISTED_FIELDS,
]

function uploadFields(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  owner: string,
  sync?: SyncUpload,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    type,
    ...DEFAULT_RESUME_APPEARANCE,
    user_id: owner,
    display_name: info.display_name,
    description: info.description,
  }

  // 身份和派生关系只能来自已核对的预留记录，不能被旧正文中的同名键覆盖。
  for (const key of RENDER_FIELDS) {
    if (resumeData[key] !== undefined) fields[key] = resumeData[key]
  }

  if (!('template_binding' in fields) && 'templateBinding' in resumeData)
    fields.template_binding = resumeData.templateBinding

  if (sync) {
    fields.resume_id = sync.resumeId
    fields.parent_resume_id = info.parent_resume_id
    fields.linked_jd_text = info.linked_jd_text
    fields.derived_metadata = info.derived_metadata
    fields.derived_status = info.derived_status
  }

  return fields
}

async function readTarget(sync: SyncUpload) {
  const { data, error } = await supabase
    .from('resume_config')
    .select(transferColumns.join(','))
    .eq('user_id', sync.expectedOwner)
    .eq('resume_id', sync.resumeId)
    .maybeSingle<Record<string, unknown>>()

  if (error) throw error

  return data
}

function matchTarget(
  fields: Record<string, unknown>,
  sync: SyncUpload,
  data: Record<string, unknown> | null,
) {
  if (data === null) {
    if (sync.requireExisting) throw new TransferConflict('missing')

    return null
  }

  if (typeof data !== 'object' || Array.isArray(data))
    throw new Error('未能核实云端简历，请重试')

  for (const key of transferColumns) {
    const actual = data[key]
    const expected = fields[key]

    // 初始建表脚本给缺少 order 的旧稿补入了 camelCase 的 12 项默认顺序。
    if (key === 'order' && expected === undefined) {
      if (
        !Array.isArray(actual) ||
        actual.some((value) => typeof value !== 'string') ||
        stableSerialize(migrateOrder(actual)) !== stableSerialize(DEFAULT_ORDER)
      )
        throw new TransferConflict()

      continue
    }

    if (stableSerialize(actual ?? null) !== stableSerialize(expected ?? null))
      throw new TransferConflict()
  }

  return { resume_id: sync.resumeId }
}

export async function verifyOfflineResumeTarget(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  sync: SyncUpload,
) {
  const fields = uploadFields(resumeData, info, type, sync.expectedOwner, sync)

  matchTarget(
    fields,
    { ...sync, requireExisting: true },
    await readTarget(sync),
  )
}

async function rejectInsert(sync: SyncUpload, error: unknown): Promise<never> {
  await sync.recordInsert?.('rejected')

  throw new TransferRejected(
    error instanceof Error ? error.message : '简历未能上传',
    {
      cause: error,
    },
  )
}

export function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  options: AnalysisUpload,
): Promise<ResumeLabel & Record<string, unknown>>

export function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type?: ResumeType,
  options?: SyncUpload,
): Promise<{ resume_id: string }>

export async function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType = 'default',
  options?: SyncUpload | AnalysisUpload,
) {
  const sync = options && 'resumeId' in options ? options : undefined

  const returning =
    options && 'forAnalysis' in options
      ? ['resume_id', 'display_name', 'updated_at', ...FORM_DATA_KEYS].join(',')
      : 'resume_id'

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')
  if (options && user.id !== options.expectedOwner)
    throw new Error('登录状态已改变，请使用发起同步时的账号重试')

  const payload = uploadFields(resumeData, info, type, user.id, sync)

  if (sync) {
    const row = await readTarget(sync)

    // 重试时一旦见过目标，即使正文不符，也不能在它被删除后重新插入。
    if (row?.resume_id === sync.resumeId && !sync.requireExisting)
      await sync.recordInsert?.('existing')

    const existing = matchTarget(payload, sync, row)

    if (existing) return existing
    if ((await readSessionOwner())?.id !== user.id)
      throw new Error('登录状态已改变')

    sync.assertCurrent?.()
    await sync.recordInsert?.('sending')

    try {
      sync.assertCurrent?.()
    } catch (error) {
      // 预留提交期间进入编辑或切号，此刻还没有发出插入请求。
      return rejectInsert(sync, error)
    }
  }

  const { data, error, status } = await supabase
    .from('resume_config')
    .insert(
      sync && payload.order === undefined
        ? { ...payload, order: DEFAULT_ORDER }
        : payload,
    )
    .select(returning)
    .single()
    .overrideTypes<ResumeLabel & Record<string, unknown>, { merge: false }>()

  if (error) {
    if (sync) {
      // 鉴权失败时读回也会被拒，下次主动重试先核对原编号。
      if (status === 401 || status === 403) return rejectInsert(sync, error)

      const row = await readTarget(sync).catch((readError: unknown) => {
        // 复查中断不改变明确拒绝的回执，重试仍须先核对原编号。
        if (status === 400) return rejectInsert(sync, error)

        throw readError
      })

      const existing = matchTarget(payload, sync, row)

      if (existing) return existing
      if (status === 400) return rejectInsert(sync, error)
    }

    throw error
  }

  if (sync && data?.resume_id !== sync.resumeId)
    throw new Error('同步目标不一致，请重试')

  resumeChanges.publish(user.id, 'created')
  notifyResumeReadChanged(data.resume_id)

  return data
}

export async function createNewResume(
  loadDefaults: (binding?: ResumeTemplateBinding) => Promise<{
    binding: ResumeTemplateBinding
    appearance: ResumeAppearanceConfig
  }>,
  info: { display_name?: string; description?: string } = {
    display_name: '简历',
    description: new Date().toLocaleDateString(),
  },
  type: ResumeType = 'default',
  options?: {
    templateBinding?: ResumeTemplateBinding
    expectedOwner?: string
    operationId?: string
    sections?: Partial<Record<(typeof FORM_DATA_KEYS)[number], unknown>>
  },
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  if (options?.expectedOwner && user.id !== options.expectedOwner)
    throw new Error('登录账号已改变，请重新确认创建简历')

  const { binding, appearance } = await loadDefaults(options?.templateBinding)

  if ((await readSessionOwner())?.id !== user.id)
    throw new Error('登录账号已改变，请重新确认创建简历')

  const { data, error } = await supabase
    .from('resume_config')
    .insert({
      ...options?.sections,
      ...(options?.operationId && { resume_id: options.operationId }),
      user_id: user.id,
      type,
      template_binding: binding,
      ...appearance,
      ...info,
    })
    .select('resume_id')
    .single()

  if (error) {
    throw error
  }

  if (
    !isCloudResumeId(data?.resume_id) ||
    (options?.operationId && data.resume_id !== options.operationId)
  )
    throw new Error('未收到新简历的编号，请在简历库中核对')

  resumeChanges.publish(user.id, 'created')
  notifyResumeReadChanged(data.resume_id)

  return { resume_id: data.resume_id }
}
