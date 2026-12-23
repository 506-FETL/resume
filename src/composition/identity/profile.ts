import { createProfileEditor } from '@/modules/identity/application/profile'
import { readProfileAccount } from '@/modules/identity/adapters/account'
import {
  prepareAvatar,
  readProfileSession,
  readProfileValue,
  updateMetadata,
} from '@/modules/identity/adapters/supabase/profile'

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
  readProfileValue,
})
