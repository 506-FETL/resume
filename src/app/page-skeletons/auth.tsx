import { authLayout } from '@/modules/identity/flows/components/auth-form/layout'
import { AuthLayout } from '@/app/layout/auth-layout'
import { PageTitle } from '@/components/layout/page-layout'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

const authPages = {
  '/login': ['登录', '邮箱', '密码'],
  '/sign-up': ['注册', '邮箱', '密码', '确认密码'],
  '/forgot-password': ['找回密码', '邮箱'],
  '/reset-password': ['设置新密码', '新密码', '确认新密码'],
}

export function AuthPageSkeleton({
  path,
  label,
}: {
  path: keyof typeof authPages
  label: string
}) {
  const [title, ...fields] = authPages[path]
  const reset = path === '/reset-password'

  return (
    <AuthLayout>
      <LoadingRegion label={label}>
        {!reset && (
          <div className={authLayout.mascot}>
            <Skeleton className='mx-auto h-4/5 aspect-[1.35] translate-y-[12.5%] rounded-xl' />
          </div>
        )}
        <div className={reset ? '' : 'mt-3'}>
          <header
            className={reset ? 'mb-(--page-section-gap)' : authLayout.heading}
          >
            <PageTitle>{title}</PageTitle>
          </header>
          <div
            className={cn(
              'flex w-full flex-col',
              reset ? 'gap-6' : authLayout.actions,
            )}
          >
            <div className={reset ? 'flex flex-col gap-6' : authLayout.fields}>
              {fields.map((name) => (
                <div
                  key={name}
                  data-slot='field'
                  className='flex w-full flex-col gap-3'
                >
                  <div
                    className={
                      path === '/login' && name === '密码'
                        ? 'text-sm font-medium'
                        : 'text-sm leading-snug font-medium'
                    }
                  >
                    {name}
                  </div>
                  <Skeleton className={reset ? 'h-9 w-full' : 'h-11 w-full'} />
                </div>
              ))}
            </div>
            <Skeleton className={reset ? 'h-9 w-full' : 'mt-1 h-11 w-full'} />
          </div>
          {!reset && (
            <div className={authLayout.footer}>
              <Skeleton className='mx-auto h-5 w-16' />
            </div>
          )}
        </div>
      </LoadingRegion>
    </AuthLayout>
  )
}
