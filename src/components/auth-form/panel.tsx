import { ArrowRight } from 'lucide-react'
import { useRef, useState, useLayoutEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PageTitle } from '@/components/layout/page-layout'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { FieldError, FieldGroup } from '@/components/ui/field'
import { useDelayedBusy } from '@/hooks/use-delayed-busy'
import { Spinner } from '@/components/ui/spinner'
import { FolderMascot, type AuthMode } from './mascot'
import { AuthFocusContext, type ActiveField } from './focus'
import { EmailField } from './fields'

const actions = {
  login: { title: '登录', submit: '登录', pending: '登录中…' },
  signup: { title: '注册', submit: '注册', pending: '创建账户中…' },
  recovery: { title: '找回密码', submit: '发送重置邮件', pending: '发送中…' },
}

export function AuthPanel({
  mode,
  email,
  onEmail,
  loading,
  error,
  onSubmit,
  children,
  footer,
  sent = false,
  loginPath,
  onEdit,
}: {
  mode: AuthMode
  email: string
  onEmail: (email: string) => void
  loading: boolean
  error: string | null
  onSubmit: () => Promise<void>
  children?: ReactNode
  footer: ReactNode
  sent?: boolean
  loginPath?: string
  onEdit?: () => void
}) {
  const [focus, setFocus] = useState<ActiveField>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (sent) containerRef.current?.focus({ preventScroll: true })
  }, [sent])

  const action = actions[mode]
  const recovery = mode === 'recovery'
  const showPending = useDelayedBusy(loading)

  return (
    <div ref={containerRef} className='outline-none' tabIndex={-1}>
      <FolderMascot
        mode={mode}
        focus={focus}
        emailLength={email.length}
        sent={sent}
        error={Boolean(error)}
      />
      <AnimatedContent animationKey={sent ? 'sent' : 'form'}>
        {sent ? (
          <div className='mt-4 text-center'>
            <div role='status'>
              <PageTitle>{recovery ? '请查收邮件' : '验证邮箱'}</PageTitle>
              <p className='mt-4 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]'>
                {recovery
                  ? '如果邮箱已注册，请用邮件中的链接重置密码。'
                  : '点击邮件里的验证链接后即可登录。'}
                <strong className='mt-1 block font-medium text-foreground'>
                  {email}
                </strong>
              </p>
            </div>
            <Button asChild className='mt-7 h-11 w-full'>
              <Link to={loginPath ?? '/login'}>返回登录</Link>
            </Button>
            {onEdit && (
              <Button
                variant='link'
                className='mt-2'
                onClick={() => {
                  containerRef.current?.focus()
                  onEdit()
                }}
              >
                修改邮箱
              </Button>
            )}
          </div>
        ) : (
          <form
            className='mt-3'
            aria-busy={loading}
            onBlur={() => setFocus(null)}
            onSubmit={async (event) => {
              event.preventDefault()

              if (loading) return

              await onSubmit()
            }}
          >
            <header className='mb-6 text-center [@media(max-height:620px)]:mb-4'>
              <PageTitle>{action.title}</PageTitle>
            </header>
            <FieldGroup className='gap-5 [@media(max-height:620px)]:gap-3'>
              <fieldset
                disabled={loading}
                className='flex min-w-0 flex-col gap-5 [@media(max-height:620px)]:gap-3 [@media(max-height:620px)]:[&_[data-slot=field]]:gap-1.5'
              >
                <AuthFocusContext value={setFocus}>
                  <EmailField
                    recovery={recovery}
                    value={email}
                    onChange={onEmail}
                  />
                  {children}
                </AuthFocusContext>
              </fieldset>
              {error && <FieldError role='alert'>{error}</FieldError>}
              <Button
                type='submit'
                disabled={loading}
                aria-busy={loading}
                className='mt-1 h-11 w-full'
              >
                {showPending ? (
                  <>
                    <Spinner data-icon='inline-start' />
                    {action.pending}
                  </>
                ) : (
                  <>
                    {action.submit}
                    <ArrowRight data-icon='inline-end' />
                  </>
                )}
              </Button>
            </FieldGroup>
            <div className='mt-5 text-center text-sm [@media(max-height:620px)]:mt-3 text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline-offset-4 [&_a:hover]:underline'>
              {footer}
            </div>
          </form>
        )}
      </AnimatedContent>
    </div>
  )
}
