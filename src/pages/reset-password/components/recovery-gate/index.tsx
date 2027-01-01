import type { ReactNode } from 'react'
import { useRecoveryNavigation } from '../../hooks/use-recovery-navigation'

export default function RecoveryGate({
  children,
  fallback,
}: {
  children: ReactNode
  fallback: ReactNode
}) {
  const pending = useRecoveryNavigation()

  return pending ? fallback : children
}
