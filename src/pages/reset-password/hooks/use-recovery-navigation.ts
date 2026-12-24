import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { sanitizeAppRedirect } from '@/modules/identity/application/auth/redirect'
import { RESET_PASSWORD_PATH } from '../const'
import { useRecoveryStore } from '../store'

export function useRecoveryNavigation() {
  const status = useRecoveryStore((state) => state.status)
  const initialize = useRecoveryStore((state) => state.initialize)
  const shouldRedirect = useRecoveryStore((state) => state.shouldRedirect)
  const finishNavigation = useRecoveryStore((state) => state.finishNavigation)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()

  useEffect(() => {
    initialize()
  }, [initialize])

  useEffect(() => {
    if (shouldRedirect) {
      const target = new URLSearchParams(search).get('redirect')

      const query = target
        ? `?redirect=${encodeURIComponent(sanitizeAppRedirect(target))}`
        : ''

      navigate(RESET_PASSWORD_PATH + query, { replace: true })

      finishNavigation()
    }
  }, [finishNavigation, navigate, search, shouldRedirect])

  return (
    status === 'checking' ||
    (shouldRedirect && pathname !== RESET_PASSWORD_PATH)
  )
}
