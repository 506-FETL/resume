import type {
  ResumeShareSnapshotSource,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'

export type SnapshotProvider = () => Promise<ResumeShareSnapshotSource>

export type VersionDialogSelection =
  | ShareVersionSelection
  | {
      kind: 'deleted-history'
      versionNo: number
      versionLabel: string
      versionCreatedAt: string
    }
