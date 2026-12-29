import type React from 'react'
import { LogIn, LogOut, ScrollText, Settings } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { createDeferredComponent } from '@/components/deferred-content'
import { QuotaMenuSkeleton } from '@/modules/model/flows/components/quota/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSidebar } from '@/components/ui/sidebar'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import useCurrentUser from '@/modules/identity/flows/hooks/use-current-user'
import { ChangelogIndicator } from './changelog-indicator'

const QuotaMenuRow = createDeferredComponent(
  () =>
    import('@/modules/model/flows/components/quota/quota-menu-row').then(
      (module) => ({
        default: module.QuotaMenuRow,
      }),
    ),
  'AI 额度',
  <QuotaMenuSkeleton />,
  { wrapFallback: false },
)

interface AccountMenuProps {
  children: React.ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
}

export function AccountMenu({
  children,
  side = 'right',
  align = 'end',
}: AccountMenuProps) {
  const user = useCurrentUser()
  const navigate = useNavigate()
  const { setOpenMobile } = useSidebar()
  const { pathname, search, hash } = useLocation()

  const returnTo = [
    '/login',
    '/sign-up',
    '/forgot-password',
    '/reset-password',
  ].includes(pathname)
    ? WORKSPACE_PATH
    : pathname + search + hash

  const handleSignOut = async () => {
    try {
      const { SignOut } =
        await import('@/modules/identity/adapters/supabase/auth')

      await SignOut()
      setOpenMobile(false)
      navigate('/login')
    } catch (error) {
      toast.error(`登出失败，请稍后重试, ${error}`)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        className='min-w-56 rounded-lg'
        side={side}
        align={align}
        sideOffset={6}
        collisionPadding={8}
      >
        {user && (
          <>
            <QuotaMenuRow />
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link to='/profile'>
              <Settings />
              账户设置
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to='/changelog'>
              <ScrollText />
              更新日志
              <ChangelogIndicator className='ml-auto' />
            </Link>
          </DropdownMenuItem>
          {user ? (
            <DropdownMenuItem onClick={handleSignOut}>
              <LogOut />
              登出
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild>
              <Link to={`/login?redirect=${encodeURIComponent(returnTo)}`}>
                <LogIn />
                登录
              </Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
