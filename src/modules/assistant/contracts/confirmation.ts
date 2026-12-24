export type ConfirmPreview =
  | {
      kind: 'resume-field'
      title: string
      sectionKey?: string
      before: unknown
      after: unknown
    }
  | {
      kind:
        | 'resume-create'
        | 'resume-recovery'
        | 'resume-delete'
        | 'job-update'
        | 'job-create'
        | 'job-delete'
        | 'version-save'
        | 'version-restore'
        | 'version-delete'
      title: string
      summary: string
    }

export interface ConfirmProposal {
  id: string
  toolName: string
  preview: ConfirmPreview
}

export type ConfirmDecision =
  | { kind: 'accept'; createAnother?: true }
  | { kind: 'reject' }
  | { kind: 'revise'; feedback: string; proposalId: string }

export type Confirmation = ConfirmProposal &
  (
    | { status: 'pending'; resolve(decision: ConfirmDecision): void }
    | { status: 'applying' }
    | { status: 'result' | 'error'; result: unknown }
  )
