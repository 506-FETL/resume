import type { ReactNode } from 'react'
import { getUserDisplayName } from '@/modules/identity/flows/hooks/use-current-user'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import { useCollaborationPanelValue } from '../../hooks/collaboration/use-collaboration-panel-value'
import { CollaborationPanelContext } from './context'

export default function CollaborationPanelProvider({
  children,
}: {
  children: ReactNode
}) {
  const currentUser = useUserStore((state) => state.currentUser)

  const activeResumeId =
    useCurrentResumeStore((state) => state.resumeId) ?? undefined

  const userDisplayName = getUserDisplayName(currentUser)

  const value = useCollaborationPanelValue({
    currentUser,
    activeResumeId,
    userDisplayName,
  })

  return (
    <CollaborationPanelContext value={value}>
      {children}
    </CollaborationPanelContext>
  )
}
