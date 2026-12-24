import { z } from 'zod'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import supabase from '@/lib/transport/supabase/client'
import { resumeChanges } from '../../application/changes'
import { resumeReferenceDate } from '../../contracts/history'
import { historyDigest } from './snapshot-hash'
import { frozenVersion } from './frozen-version'

const baseline = z.object({
  current_version_id: z.number().int().positive(),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
})

const pendingSave = z.object({
  operation: z.uuid(),
  day: z.iso.date(),
  baseline: baseline.nullable(),
})

type PendingSave = z.infer<typeof pendingSave>

type Kind = 'manual' | 'ai_optimize' | 'quick'

// 按账号、简历、来源和意图摘要找回未确认的请求。浏览器不保留正文和版本说明。
const pending = new Map<string, PendingSave>()

function readPending(key: string) {
  const existing = pending.get(key)

  if (existing) return existing

  try {
    const raw = globalThis.sessionStorage?.getItem(key)

    if (raw) return pendingSave.parse(JSON.parse(raw))
  } catch {
    // 存储不可用时仍可在当前页面重试。
  }

  return null
}

function recordPending(key: string, request: PendingSave) {
  pending.set(key, request)

  try {
    globalThis.sessionStorage?.setItem(key, JSON.stringify(request))
  } catch {
    // 保留内存中的操作号。
  }
}

function complete(key: string, operation: string) {
  if (readPending(key)?.operation !== operation) return

  pending.delete(key)

  try {
    globalThis.sessionStorage?.removeItem(key)
  } catch {
    // 已经取得数据库回执。
  }
}

async function prepare(
  key: string,
  owner: string,
  resumeId: string,
  kind: Kind,
) {
  const previous = readPending(key)

  if (previous) return previous

  let original: PendingSave['baseline'] = null

  if (kind === 'quick') {
    const { data, error } = await supabase
      .from('resume_config')
      .select('current_version_id,updated_at')
      .eq('user_id', owner)
      .eq('resume_id', resumeId)
      .single()

    const row = baseline.safeParse(data)

    if (error || !row.success)
      throw new Error('无法核对当前版本，请刷新后重试', { cause: error })

    original = row.data

    const concurrent = readPending(key)

    if (concurrent) return concurrent
  }

  const request = {
    operation: crypto.randomUUID(),
    day: resumeReferenceDate(new Date()),
    baseline: original,
  }

  recordPending(key, request)

  return request
}

export async function saveHistoryVersion(
  resumeId: string,
  kind: Kind,
  command: Record<string, unknown>,
  assertCurrent?: (id: string) => void,
) {
  const owner = (await readSessionOwner())?.id

  if (!owner) throw new Error('用户未登录')

  assertCurrent?.(owner)

  const key =
    'resume-save:' + (await historyDigest([owner, resumeId, kind, command]))

  const request = await prepare(key, owner, resumeId, kind)
  const { operation } = request

  const verify = async () => {
    if ((await readSessionOwner())?.id !== owner)
      throw new Error('账号已切换，请回到原账号核对历史版本')

    assertCurrent?.(owner)
  }

  await verify()

  const { data, error } = await supabase.rpc('save_resume_version_once', {
    p_owner: owner,
    p_operation: operation,
    p_resume_id: resumeId,
    p_kind: kind,
    p_command: request.baseline
      ? {
          ...command,
          base_updated_at: request.baseline.updated_at,
          active_id: request.baseline.current_version_id,
        }
      : { ...command, projection_reference_date: request.day },
  })

  await verify()

  if (error?.code === 'PS409' || error?.code === 'PS410') {
    complete(key, operation)

    throw new Error(
      error.code === 'PS410'
        ? '先前保存的版本已删除，请刷新后核对'
        : '简历或保存请求已变化，请刷新后重新确认',
    )
  }
  if (error?.code === '42501')
    throw new Error('当前账号无法保存这份简历或关联岗位')

  const receipt = z
    .object({
      operation_id: z.literal(operation),
      resume_id: z.literal(resumeId),
      kind: z.literal(kind),
      replayed: z.boolean(),
      active_id: z.number().int().positive().nullable(),
      version: frozenVersion,
    })
    .safeParse(data)

  if (error || !receipt.success)
    throw new Error('未能确认版本已保存，请按原内容重试', {
      cause: error ?? receipt.error,
    })

  const { version, active_id: activeId, replayed } = receipt.data

  if (
    version.user_id !== owner ||
    version.resume_id !== resumeId ||
    (kind === 'quick'
      ? activeId === null ||
        activeId === version.id ||
        version.id !== request.baseline?.current_version_id
      : activeId !== null ||
        version.content_hash !== command.content_hash ||
        version.source_type !== kind ||
        version.projection_reference_date !== request.day)
  )
    throw new Error('未能确认版本已保存，请按原内容重试')

  complete(key, operation)
  resumeChanges.publish(owner, 'version')

  return { version, replayed, activeId }
}
