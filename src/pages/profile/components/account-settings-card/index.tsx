import type { User } from '@supabase/supabase-js'
import { UpdatePasswordDialog } from '@/modules/identity/flows/components/update-password-dialog'
import {
  LoginRow,
  LoginSection,
} from '@/modules/identity/ui/profile/profile-layout'
import { getLoginMethod } from '../../utils'
import { SessionInfo } from '../session-info'
import { EmailRow } from './email-row'

export function AccountSettingsCard({ user }: { user: User }) {
  return (
    <LoginSection>
      <EmailRow
        email={user.email || ''}
        verified={Boolean(user.email_confirmed_at)}
      />
      <LoginRow label='登录方式' action={<UpdatePasswordDialog />}>
        {getLoginMethod(user.app_metadata.provider)}
      </LoginRow>
      <SessionInfo lastSignInAt={user.last_sign_in_at} />
    </LoginSection>
  )
}
