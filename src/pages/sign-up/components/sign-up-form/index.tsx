import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthPanel } from '@/modules/identity/flows/components/auth-form/panel'
import { PasswordField } from '@/modules/identity/flows/components/auth-form/fields'
import { authErrorMessage } from '@/modules/identity/adapters/auth-error'
import { SignUpWithEmail } from '@/modules/identity/adapters/supabase/auth'
import { WORKSPACE_PATH } from '@/lib/workspace-path'

export function SignUpForm({
  redirect = WORKSPACE_PATH,
}: {
  redirect?: string
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const loginPath = `/login?redirect=${encodeURIComponent(redirect)}`

  async function handleSignUp() {
    setError(null)

    if (password !== repeatPassword) {
      setError('两次输入的密码不匹配')

      return
    }

    setIsLoading(true)

    try {
      await SignUpWithEmail(
        email,
        password,
        new URL(loginPath, window.location.origin).href,
      )

      setSuccess(true)
    } catch (error: unknown) {
      setError(authErrorMessage(error, '暂时无法创建账户，请稍后重试。'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthPanel
      mode='signup'
      email={email}
      onEmail={setEmail}
      loading={isLoading}
      error={error}
      onSubmit={handleSignUp}
      sent={success}
      loginPath={loginPath}
      footer={<Link to={loginPath}>返回登录</Link>}
    >
      <PasswordField create value={password} onChange={setPassword} />
      <PasswordField
        create
        repeat
        value={repeatPassword}
        onChange={setRepeatPassword}
      />
    </AuthPanel>
  )
}
