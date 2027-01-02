'use client'

import { EllipsisVertical } from 'lucide-react'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import useCurrentUser from '@/modules/identity/flows/hooks/use-current-user'
import useUserStore from '@/modules/identity/store'
import { Skeleton } from '@/components/ui/skeleton'
import { CurrentUserAvatar } from '@/modules/identity/flows/components/current-user-avatar'
import { AccountMenu } from './account-menu'
import { ChangelogIndicator } from './changelog-indicator'

export function NavUser() {
  const user = useCurrentUser()
  const { isMobile } = useSidebar()
  const unknown = useUserStore((state) => state.authStatus === 'unknown')

  if (unknown) return <Skeleton className='h-12 w-full' />

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <AccountMenu side={isMobile ? 'bottom' : 'right'}>
          <SidebarMenuButton
            size='lg'
            className='data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground'
          >
            <span className='relative shrink-0'>
              <CurrentUserAvatar />
              <ChangelogIndicator className='absolute top-0 right-0 ring-2 ring-sidebar' />
            </span>
            <div className='grid flex-1 text-left text-sm leading-tight'>
              <span className='truncate font-medium'>
                {user ? user.user_metadata.full_name : '未登录'}
              </span>
              {user?.email && (
                <span className='truncate text-xs text-muted-foreground'>
                  {user.email}
                </span>
              )}
            </div>
            <EllipsisVertical className='ml-auto size-4' />
          </SidebarMenuButton>
        </AccountMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
