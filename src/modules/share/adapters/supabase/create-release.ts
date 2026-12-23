import { markPendingActivation } from './pending-activation'
import supabase from '@/lib/transport/supabase/client'
import {
  ShareInsertRejected,
  type CreationSettings,
} from '../../contracts/publication'
import type { ResolvedResumeShareRelease } from '../../contracts/share.types'
import {
  SHARE_PUBLISH_TIMEOUT_MS,
  toPublishError,
  toShareReleaseRpcParameters,
} from './release-publication'

export function generateToken() {
  // 64 位十六进制随机串（两段 uuid 去横线拼接），足够长以抵抗枚举
  return (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
}

export async function insertShareRelease(
  resumeId: string,
  release: ResolvedResumeShareRelease,
  policy: CreationSettings & { token: string },
) {
  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, SHARE_PUBLISH_TIMEOUT_MS)

  try {
    const { data, error, status } = await supabase
      .rpc('create_resume_share_release', {
        ...toShareReleaseRpcParameters(release),
        p_resume_id: resumeId,
        p_token: policy.token,
        p_label: policy.label,
        p_expires_at: policy.expiresAt,
        p_purpose: policy.purpose,
        p_show_phone: policy.showPhone,
        p_show_email: policy.showEmail,
        p_allow_comments: policy.allowComments,
        p_activate: policy.activate,
      })
      .abortSignal(controller.signal)

    if (error) {
      if (status >= 400 && status < 500 && status !== 408 && status !== 409)
        throw new ShareInsertRejected(toPublishError(error, false).message, {
          cause: error,
        })

      throw error
    }

    if (typeof data !== 'string' || !data) throw new Error('未收到链接编号')

    if (!policy.activate) markPendingActivation(data)

    return data
  } catch (error) {
    throw toPublishError(error, timedOut)
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}
