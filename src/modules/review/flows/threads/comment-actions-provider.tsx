import {
  CommentActionsContext,
  useSessionActions,
} from './hooks/use-comment-actions'
import { Context } from './comment-context'
import type { ReactNode } from 'react'
import type { ResumeCommentContextValue } from './types'

function Actions({ children }: { children: ReactNode }) {
  const actions = useSessionActions()

  return (
    <CommentActionsContext value={actions}>{children}</CommentActionsContext>
  )
}

export function ResumeCommentContext({
  value,
  children,
}: {
  value: ResumeCommentContextValue
  children: ReactNode
}) {
  return (
    <Context value={value}>
      <Actions>{children}</Actions>
    </Context>
  )
}
