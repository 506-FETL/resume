import type { PendingRestores } from '@/modules/resume/adapters/history/queries/timeline'
import type { VersionFilterCriteria } from '../../filter'
import type {
  LatestHistoryVersion,
  HistoryVersionDeletion,
  ResumeHistoryVersionListItem,
  ResumeHistoryVersionRecord,
} from '@/modules/resume/contracts/history'
import type { StoreApi } from 'zustand'
import type {
  HistoryCurrentResume,
  RestoreSelection,
  RestoreStrategy,
  VersionMetadataDraft,
} from '../../types'
import type { HistoryStoreState } from '../types'

export interface HistoryDataSlice {
  resetAccount: (accountId: string | null) => void
  resumeId: string | null
  currentResume: HistoryCurrentResume | null
  versions: ResumeHistoryVersionListItem[]
  snapshotGeneration: number
  error: string | null
  currentResumeLoading: boolean
  currentResumeError: string | null
  currentResumeMissing: boolean
  timelineVersions: ResumeHistoryVersionListItem[]
  versionFilter: VersionFilterCriteria
  versionPage: number
  matchingVersions: number | null
  versionSummaryReady: boolean
  versionTotal: number | null
  latestVersion: LatestHistoryVersion | null
  showVersionPage: (
    filter: VersionFilterCriteria,
    page: number,
  ) => Promise<void>
  versionsLoading: boolean
  versionsError: string | null
  versionsLoaded: boolean

  init: (resumeId: string | null | undefined) => Promise<void>
  reload: () => Promise<void>
  reloadCurrentResume: () => Promise<void>
  reloadVersions: () => Promise<void>
  saveCurrentVersion: (
    draft: VersionMetadataDraft,
  ) => Promise<ResumeHistoryVersionRecord | null>
  updateVersionMetadata: (
    original: ResumeHistoryVersionListItem,
    draft: VersionMetadataDraft,
  ) => Promise<ResumeHistoryVersionListItem | null>
  restoreVersion: (
    selection: RestoreSelection,
    strategy: RestoreStrategy,
  ) => Promise<ResumeHistoryVersionRecord | null>
  deleteVersion: (
    target: HistoryVersionDeletion,
    generation: number,
  ) => Promise<boolean>
}

export type Set = StoreApi<HistoryStoreState>['setState']

export type Get = StoreApi<HistoryStoreState>['getState']

export interface TimelinePage {
  pending: PendingRestores
  latest: LatestHistoryVersion | null
  filter: VersionFilterCriteria
  page: number
  total: number
  items: ResumeHistoryVersionListItem[]
}

export interface HistoryRuntime {
  replaceKnownVersions: boolean
  requestId: number
  accountId: string | null
}
