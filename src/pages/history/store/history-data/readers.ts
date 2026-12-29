import { toast } from 'sonner'
import {
  pendingResumeRestores,
  acknowledgeResumeRestores,
} from '@/modules/resume/adapters/history/commands'
import { isResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { getResumeHistoryResume } from '@/modules/template/application/resume-history'
import { buildCurrentResume } from '../../utils/versions'
import type { Get, HistoryRuntime, Set } from './types'

export const isCurrent = (
  runtime: HistoryRuntime,
  get: Get,
  generation: number,
  resumeId: string | null,
) => generation === runtime.requestId && get().resumeId === resumeId

export const readCurrentResume = async (
  runtime: HistoryRuntime,
  set: Set,
  get: Get,
  resumeId: string,
  generation: number,
) => {
  set({
    currentResumeLoading: true,
    currentResumeError: null,
    currentResumeMissing: false,
  })

  try {
    const resume = await getResumeHistoryResume(resumeId)
    const currentResume = await buildCurrentResume(resume)

    if (!isCurrent(runtime, get, generation, resumeId)) return false

    set({ currentResume, currentResumeLoading: false })

    return true
  } catch (error) {
    if (!isCurrent(runtime, get, generation, resumeId)) return false

    set({
      currentResumeLoading: false,
      ...(isResumeNotFoundError(error) && {
        currentResume: null,
        currentResumeMissing: true,
      }),
      currentResumeError:
        error instanceof Error ? error.message : '当前简历加载失败',
    })

    return false
  }
}

// 仅核实已完成的操作。页面重载及重登后都不能据此重放正文。
export async function reportPendingRestores(
  runtime: HistoryRuntime,
  get: Get,
  resumeId: string,
  generation: number,
) {
  const ownerId = runtime.accountId

  if (!ownerId) return

  const current = () =>
    runtime.accountId === ownerId &&
    isCurrent(runtime, get, generation, resumeId)

  try {
    const pending = await pendingResumeRestores(ownerId, resumeId)

    if (!current() || !pending.length) return

    const last = pending[0]

    const result = !last.version_exists
      ? '恢复记录后来已被删除'
      : !last.still_current
        ? '此后简历又有修改'
        : '请核对当前内容'

    toast.info(
      pending.length > 1
        ? `此前已完成 ${pending.length} 次恢复，最后一次恢复到 V${last.target_no}。${result}。`
        : `此前已恢复到 V${last.target_no}。${result}。`,
    )

    // 回执确认失败仅影响下次提醒，不能将已提交的恢复显示为失败。
    acknowledgeResumeRestores(
      ownerId,
      resumeId,
      pending.map((item) => item.operation_id),
    ).catch(() => undefined)
  } catch {
    if (current()) toast.error('暂时无法核对上次恢复结果，请刷新版本记录后再试')
  }
}
