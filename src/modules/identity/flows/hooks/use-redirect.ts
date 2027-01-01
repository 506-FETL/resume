import { useEffect } from 'react'
import { useMatch, useNavigate } from 'react-router-dom'
import useUserStore from '@/modules/identity/store'

export default function useAlreadyLoggedRedirect(
  authPath: '/login' | '/sign-up',
  redirect: string,
) {
  const active = Boolean(useMatch(authPath))

  const authenticated = useUserStore(
    (state) => state.authStatus === 'authenticated',
  )

  const navigate = useNavigate()

  useEffect(() => {
    // 退场中的表单仍挂载，此时导航由新页面接管。
    if (active && authenticated) navigate(redirect, { replace: true })
  }, [active, authenticated, navigate, redirect])
}
