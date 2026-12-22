import { Monitor, Smartphone } from 'lucide-react'
import { LoginRow } from '@/modules/identity/ui/profile/profile-layout'
import { formatRelativeTime } from '@/utils/date'
import { getDeviceInfo } from '../../utils'

export function SessionInfo({ lastSignInAt }: { lastSignInAt?: string }) {
  const device = getDeviceInfo(navigator.userAgent)
  const DeviceIcon = device.mobile ? Smartphone : Monitor

  return (
    <>
      <LoginRow label='当前设备'>
        <DeviceIcon className='size-4' aria-hidden />
        {device.name}
      </LoginRow>
      <LoginRow label='最近登录'>
        {lastSignInAt && Number.isFinite(Date.parse(lastSignInAt)) ? (
          <time
            dateTime={lastSignInAt}
            title={new Date(lastSignInAt).toLocaleString('zh-CN')}
          >
            {formatRelativeTime(lastSignInAt, true)}
          </time>
        ) : (
          '未知'
        )}
      </LoginRow>
    </>
  )
}
