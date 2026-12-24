import { readSessionOwner } from '@/lib/transport/supabase/session'
import type { TrackerRequestGuard } from '../../contracts/account'
import { trackerLoginRequired, trackerProcessError } from '../process-error'

export async function submissionOwner(assertUser?: TrackerRequestGuard) {
  const user = await readSessionOwner().catch((cause: unknown) => {
    throw trackerProcessError(cause)
  })

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired('请先登录')

  return user.id
}
