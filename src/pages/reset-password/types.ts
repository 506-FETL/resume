export type RecoveryStatus =
  | 'checking'
  | 'idle'
  | 'ready'
  | 'invalid'
  | 'success'

export type { RecoveryIdentity } from '@/modules/identity/public/recovery'
