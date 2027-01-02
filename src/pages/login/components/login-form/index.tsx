import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthPanel } from '@/modules/identity/flows/components/auth-form/panel'
import { PasswordField } from '@/modules/identity/flows/components/auth-form/fields'
import { authErrorMessage } from '@/modules/identity/adapters/auth-error'
import { SignInWithEmailAndPassword } from '@/modules/identity/adapters/supabase/auth'
import useUserStore from '@/modules/identity/store'

export function LoginForm({ redirect }: { redirect: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const navigate = useNavigate()
  const query = '?redirect=' + encodeURIComponent(redirect)

  async function handleLogin() {
    setIsLoading(true)
    setError(null)

    try {
      const user = await SignInWithEmailAndPassword(email, password)

      useUserStore.getState().setCurrentUser(user)
      navigate(redirect, { replace: true })
    } catch (error: unknown) {
      setError(authErrorMessage(error, '暂时无法登录，请稍后重试。'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthPanel
      mode='login'
      email={email}
      onEmail={setEmail}
      loading={isLoading}
      error={error}
      onSubmit={handleLogin}
      footer={<Link to={'/sign-up' + query}>注册账号</Link>}
    >
      <PasswordField value={password} onChange={setPassword}>
        <Link
          to={'/forgot-password' + query}
          className='-my-1.5 inline-flex min-h-8 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline'
        >
          忘记密码？
        </Link>
      </PasswordField>
    </AuthPanel>
  )
}
