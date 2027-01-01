import { accountIdentity } from '@/modules/identity/store/account'
import { trackerLoginRequired } from './process-error'

export function trackerOwner() {
  const { userId } = accountIdentity.getState()

  if (!userId) throw trackerLoginRequired()

  return userId
}
