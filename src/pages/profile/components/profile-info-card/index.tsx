import type { User } from '@supabase/supabase-js'
import { ProfileFolder } from '@/modules/identity/ui/profile/profile-layout'
import { ReadonlyField } from '../readonly-field'
import { NameRow } from './name-row'

export function ProfileInfoCard({ user }: { user: User }) {
  return (
    <ProfileFolder
      identity={<NameRow fullName={user.user_metadata.full_name || ''} />}
      dates={
        <>
          <ReadonlyField label='注册时间' value={user.created_at} />
          <ReadonlyField label='最后更新' value={user.updated_at} />
        </>
      }
    />
  )
}
