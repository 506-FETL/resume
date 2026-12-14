import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import type { AccountPage } from '@/routes/account-pages'
import { WorkspaceIntro } from '@/components/workspace-intro'
import { RouteSkeleton } from '@/components/route-skeleton'
import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import useUserStore from '@/store/user'

interface AuthRequiredProps extends AccountPage {
  children: ReactNode
}

/** 登录态确认前不挂载云端页面，避免将访客误判为加载中或请求失败。 */
export function AuthRequired({
  title,
  action,
  illustration,
  children,
}: AuthRequiredProps) {
  const authStatus = useUserStore((state) => state.authStatus)
  const location = useLocation()
  const redirect = `${location.pathname}${location.search}${location.hash}`

  return (
    <AnimatedContent
      animationKey={authStatus === 'anonymous' ? 'anonymous' : 'content'}
      className='h-full min-h-0'
    >
      {authStatus === 'unknown' ? (
        <RouteSkeleton
          pathname={location.pathname}
          location={location}
          label='正在确认登录状态'
        />
      ) : authStatus === 'anonymous' ? (
        <PageLayout className='min-h-full justify-center pb-[14dvh]'>
          <WorkspaceIntro
            title={<PageTitle>{title}</PageTitle>}
            illustration={illustration}
          >
            <Button
              asChild
              size='lg'
              className='gap-2 px-4 has-data-[icon=inline-end]:pr-3'
            >
              <Link to={`/login?redirect=${encodeURIComponent(redirect)}`}>
                {action}
                <ArrowRight data-icon='inline-end' />
              </Link>
            </Button>
          </WorkspaceIntro>
        </PageLayout>
      ) : (
        children
      )}
    </AnimatedContent>
  )
}
