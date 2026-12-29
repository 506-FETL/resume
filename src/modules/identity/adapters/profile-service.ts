import { createProfileEditor } from '@/modules/identity/application/profile'
import { readProfileAccount } from '@/modules/identity/adapters/account'
import {
  prepareAvatar,
  readProfileSession,
  updateMetadata,
} from '@/modules/identity/adapters/supabase/profile'
import { changePassword as updatePassword } from '@/modules/identity/adapters/supabase/change-password'
import { accountIdentity } from '@/modules/identity/adapters/account'

export { getUserProfile } from '@/modules/identity/adapters/supabase/profile'

export const {
  beginProfileEdit,
  isCurrentProfileEdit,
  changeAvatar,
  updateProfile,
} = createProfileEditor({
  readProfileAccount,
  readProfileSession,
  prepareAvatar,
  updateMetadata,
})

export const changePassword = updatePassword.bind(
  null,
  accountIdentity.getState,
)
