import type { useResumeLoader } from '../../hooks/document/use-resume-loader'

export type EditorWorkspaceProps = Pick<
  ReturnType<typeof useResumeLoader>,
  'currentUser' | 'loading'
>
