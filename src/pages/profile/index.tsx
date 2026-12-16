import { Navigate } from 'react-router-dom'
import { ProfilePageSkeleton } from '@/components/page-skeletons/profile'
import { QuotaCard } from '@/components/quota/quota-card'
import { PreferencesCard } from '@/features/profile/preferences-card'
import { ProfileLayout } from '@/features/profile/profile-layout'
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
      <PreferencesCard />
    </ProfileLayout>
  )
}
