import { AiConnections } from './components/ai-connections'
import { Navigate } from 'react-router-dom'
import { ProfilePageSkeleton } from '@/app/page-skeletons/profile'
import { QuotaCard } from '@/modules/model/flows/components/quota/quota-card'
import { PreferencesCard } from '@/modules/identity/ui/profile/preferences-card'
import { ProfileLayout } from '@/modules/identity/ui/profile/profile-layout'
import { AccountSettingsCard } from './components/account-settings-card'
import { ProfileInfoCard } from './components/profile-info-card'
import { useProfileAccount } from './store'

export default function ProfilePage() {
  const user = useProfileAccount()

  if (user === null) return <Navigate to='/login?redirect=%2Fprofile' replace />
  if (!user) return <ProfilePageSkeleton />

  return (
    <ProfileLayout key={user.id}>
      <ProfileInfoCard user={user} />
      <AccountSettingsCard user={user} />
      <QuotaCard />
      <AiConnections userId={user.id} />
      <PreferencesCard />
    </ProfileLayout>
  )
}
