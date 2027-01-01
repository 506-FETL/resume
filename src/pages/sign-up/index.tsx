import { AuthLayout } from '@/app/layout/auth-layout'
import useAlreadyLoggedRedirect from '@/modules/identity/flows/hooks/use-redirect'
import { SignUpForm } from './components/sign-up-form'
import { useSearchParams } from 'react-router-dom'
import { sanitizeAppRedirect } from '@/modules/identity/application/auth/redirect'

function Signup() {
  const [searchParams] = useSearchParams()
  const redirect = sanitizeAppRedirect(searchParams.get('redirect'))

  useAlreadyLoggedRedirect('/sign-up', redirect)

  return (
    <AuthLayout>
      <SignUpForm redirect={redirect} />
    </AuthLayout>
  )
}

export default Signup
