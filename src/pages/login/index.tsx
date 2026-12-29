import { useSearchParams } from 'react-router-dom'
import { AuthLayout } from '@/app/layout/auth-layout'
import useAlreadyLoggedRedirect from '@/modules/identity/flows/hooks/use-redirect'
import { sanitizeAppRedirect } from '@/modules/identity/application/auth/redirect'
import { LoginForm } from './components/login-form'

function Login() {
  const [searchParams] = useSearchParams()
  const redirect = sanitizeAppRedirect(searchParams.get('redirect'))

  useAlreadyLoggedRedirect('/login', redirect)

  return (
    <AuthLayout>
      <LoginForm redirect={redirect} />
    </AuthLayout>
  )
}

export default Login
