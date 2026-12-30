export { sendRecoveryEmail } from '@/modules/identity/adapters/recovery-email'

export {
  initializeRecovery,
  updateRecoveryPassword,
  verifyRecoveryIdentity,
  verifyRecoveryToken,
  watchRecoverySession,
} from '@/modules/identity/adapters/recovery'

export type { RecoveryIdentity } from '@/modules/identity/adapters/recovery'
