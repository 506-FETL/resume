import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AuthPanel } from '@/modules/identity/flows/components/auth-form/panel'
import { sanitizeAppRedirect } from '@/modules/identity/application/auth/redirect'
import { authErrorMessage } from '@/modules/identity/adapters/auth-error'
import { sendRecoveryEmail } from '@/modules/identity/adapters/recovery-email'

export function ForgotPasswordForm() {
  const [params] = useSearchParams()
  const target = params.get('redirect')

  const query = target
    ? `?redirect=${encodeURIComponent(sanitizeAppRedirect(target))}`
    : ''

  const loginPath = '/login' + query
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  async function handleForgotPassword() {
    setIsLoading(true)
    setError(null)

    try {
      const { error } = await sendRecoveryEmail(email, {
        redirectTo: new URL(`/reset-password${query}`, window.location.origin)
          .href,
      })

      if (error) throw error

      setSuccess(true)
    } catch (error: unknown) {
      setError(authErrorMessage(error, '暂时无法发送邮件，请稍后重试。'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthPanel
      mode='recovery'
      email={email}
      onEmail={setEmail}
      loading={isLoading}
      error={error}
      onSubmit={handleForgotPassword}
      sent={success}
      loginPath={loginPath}
      onEdit={() => setSuccess(false)}
      footer={<Link to={loginPath}>返回登录</Link>}
    />
  )
}
