import { changePassword as updatePassword } from '@/modules/identity/adapters/supabase/change-password'
import { accountIdentity } from './account'

export { sendRecoveryEmail } from '@/modules/identity/adapters/recovery-email'

export const changePassword = updatePassword.bind(
  null,
  accountIdentity.getState,
)
