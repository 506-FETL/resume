import supabase from '@/lib/transport/supabase/client'
import type { CreationSettings } from '../../application/create-release'
import type { ResolvedResumeShareRelease } from '../../contracts/share.types'
import {
  SHARE_PUBLISH_TIMEOUT_MS,
  toPublishError,
  toShareReleaseRpcParameters,
} from './release-publication'

function generateToken() {
  // 64 位十六进制随机串（两段 uuid 去横线拼接），足够长以抵抗枚举
  return (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
}

export async function insertShareRelease(
  resumeId: string,
  release: ResolvedResumeShareRelease,
  policy: CreationSettings,
) {
  const token = generateToken()
  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, SHARE_PUBLISH_TIMEOUT_MS)

  try {
    const { data, error } = await supabase
      .rpc('create_resume_share_release', {
        ...toShareReleaseRpcParameters(release),
        p_resume_id: resumeId,
        p_token: token,
        p_label: policy.label,
        p_expires_at: policy.expiresAt,
        p_purpose: policy.purpose,
        p_show_phone: policy.showPhone,
        p_show_email: policy.showEmail,
        p_allow_comments: policy.allowComments,
        p_activate: policy.activate,
      })
      .abortSignal(controller.signal)

    if (error) throw error

    return data as string
  } catch (error) {
    throw toPublishError(error, timedOut)
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}
