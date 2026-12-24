export {
  SignInWithEmailAndPassword,
  SignUpWithEmail,
  SignOut,
} from '@/modules/identity/adapters/supabase/auth'

export { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'

export {
  watchSessionUser,
  watchAccessRecovery,
} from '@/modules/identity/adapters/supabase/events'

export { authErrorMessage } from '@/modules/identity/adapters/auth-error'
