import { PageTitle } from '@/components/layout/page-layout'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import React, { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { sanitizeAppRedirect } from '@/lib/auth/redirect'
import { authErrorMessage } from '@/lib/auth/feedback'
import { DURATION, EASE } from '@/lib/motion'
import supabase from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

export function ForgotPasswordForm({
  className,
  ...props
}: React.ComponentPropsWithoutRef<'div'>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [params] = useSearchParams()
  const target = params.get('redirect')

  const query = target
    ? `?redirect=${encodeURIComponent(sanitizeAppRedirect(target))}`
    : ''

  const reduceMotion = useReducedMotion()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL(`/reset-password${query}`, window.location.origin)
          .href,
      })

      if (error) throw error

      containerRef.current?.focus({ preventScroll: true })
      setSuccess(true)
    } catch (error: unknown) {
      setError(authErrorMessage(error, '暂时无法发送邮件，请稍后重试。'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      className={cn('flex flex-col gap-6 outline-none', className)}
      {...props}
    >
      <AnimatedContent animationKey={success ? 'success' : 'form'}>
        {success ? (
          <Card className='gap-(--page-section-gap) overflow-visible rounded-none bg-transparent py-0 shadow-none ring-0'>
            <CardHeader className='gap-3 px-0'>
              <PageTitle>请查收邮件</PageTitle>
              <CardDescription>
                如果你使用邮箱和密码注册，将收到密码重置邮件。
              </CardDescription>
            </CardHeader>
            <CardContent className='flex flex-col gap-2 px-0'>
              <Button asChild>
                <Link to={`/login${query}`}>返回登录</Link>
              </Button>
              <Button
                variant='outline'
                onClick={() => {
                  containerRef.current?.focus({ preventScroll: true })
                  setSuccess(false)
                }}
              >
                修改邮箱
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className='gap-(--page-section-gap) overflow-visible rounded-none bg-transparent py-0 shadow-none ring-0'>
            <CardHeader className='gap-3 px-0'>
              <PageTitle>找回密码</PageTitle>
              <CardDescription>重置链接将发送至注册邮箱。</CardDescription>
            </CardHeader>
            <CardContent className='px-0'>
              <form onSubmit={handleForgotPassword}>
                <FieldGroup className='gap-6'>
                  <Field>
                    <FieldLabel htmlFor='email'>邮箱</FieldLabel>
                    <Input
                      id='email'
                      type='email'
                      autoComplete='email'
                      name='email'
                      placeholder='m@example.com'
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </Field>
                  <AnimatePresence initial={false}>
                    {error && (
                      <motion.div
                        key='error'
                        initial={{
                          opacity: reduceMotion ? 1 : 0,
                          height: reduceMotion ? 'auto' : 0,
                        }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{
                          opacity: 0,
                          height: 0,
                          transition: {
                            duration: reduceMotion ? 0 : DURATION.fast,
                            ease: EASE.in,
                          },
                        }}
                        transition={{
                          duration: reduceMotion ? 0 : DURATION.base,
                          ease: EASE.out,
                        }}
                        className='overflow-hidden'
                      >
                        <FieldError role='alert'>{error}</FieldError>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <Button
                    type='submit'
                    className='w-full'
                    disabled={isLoading}
                    aria-busy={isLoading}
                  >
                    <AnimatedContent
                      as='span'
                      animationKey={isLoading ? 'loading' : 'idle'}
                      className='inline-flex items-center gap-2'
                    >
                      {isLoading && <Spinner data-icon='inline-start' />}
                      {isLoading ? '发送中...' : '发送重置邮件'}
                    </AnimatedContent>
                  </Button>
                </FieldGroup>
                <div className='mt-4 text-center text-sm'>
                  <Link
                    to={`/login${query}`}
                    className='underline underline-offset-4'
                  >
                    返回登录
                  </Link>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </AnimatedContent>
    </div>
  )
}
