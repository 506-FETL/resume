import { AuthLayout } from '@/app/layout/auth-layout'
import { ForgotPasswordForm } from './components/forgot-password-form'

function ForgotPassword() {
  return (
    <AuthLayout>
      <ForgotPasswordForm />
    </AuthLayout>
  )
}

export default ForgotPassword
