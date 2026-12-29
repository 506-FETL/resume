import { vi } from 'vitest'
import { share } from '@/modules/share/flows/__SPEC__/fixtures'
import type {
  ResolvedResumeShareRelease,
  ResumeShareRecord,
  ResumeShareSnapshotSource,
} from '../../contracts/share.types'
import type { bindReleaseCreation, CreationContext } from '../create-release'
import { createCreationJournal } from '../creation-recovery'

export const source: ResumeShareSnapshotSource = {
  snapshot: {} as ResumeShareSnapshotSource['snapshot'],
  templateManifest: {} as ResumeShareSnapshotSource['templateManifest'],
  displayName: '已保存',
}

export const frozen: ResolvedResumeShareRelease = {
  ...source,
  source: {
    kind: 'history',
    versionId: 8,
    versionNo: 2,
    versionCreatedAt: '2026-05-01',
    versionLabel: '投递',
  },
  versionId: 8,
  documentRevision: 1,
  projectionReferenceDate: '2026-05-01',
  commentAnchorDocument: {
    version: 1,
    projectionReferenceDate: '2026-05-01',
    nodes: [],
  },
  commentDocumentHash: '正文',
}

export const currentInput = {
  selection: { kind: 'current' },
  displayName: source.displayName,
} as const

export const historyInput = {
  selection: { kind: 'history', versionId: frozen.versionId },
  displayName: frozen.displayName,
} as const

export const created: ResumeShareRecord = {
  ...share,
  id: 'share',
  versionId: frozen.versionId,
  source: frozen.source,
  currentRelease: { ...share.currentRelease, source: frozen.source },
  token: 'fixture',
  label: null,
  showPhone: true,
  allowComments: false,
  purpose: 'application',
}

export function context(): CreationContext {
  return {
    ownerId: 'owner',
    generation: 0,
    assertCurrent: vi.fn(),
    journal: createCreationJournal(),
    invalidateVersions: vi.fn(),
  }
}

type Ports = Parameters<typeof bindReleaseCreation>[0]

export function creationPorts() {
  return {
    currentUser: vi.fn(async () => ({ id: 'owner' })),
    readJob: vi.fn(async () => ({
      id: 'job',
      company: '公司',
      resumeId: 'resume',
    })),
    prepareFreeze: vi.fn(
      async (
        resumeId: string,
        versionName: string,
        companyId: string | null,
      ) => ({
        command: {
          operationId: crypto.randomUUID(),
          resumeId,
          versionName,
          companyId,
          snapshot: source.snapshot,
          projectionReferenceDate: frozen.projectionReferenceDate,
        },
        displayName: source.displayName,
      }),
    ),
    freezeSaved: vi.fn<
      Parameters<typeof bindReleaseCreation>[0]['freezeSaved']
    >(async () => frozen),
    issueToken: vi.fn(() => 'fixture'),
    issueOperationId: vi.fn(() => crypto.randomUUID()),
    inspect: vi.fn<Ports['inspect']>(async () => null),
    acknowledge: vi.fn<Ports['acknowledge']>(async () => {}),
    recoverFrozen: vi.fn<Ports['recoverFrozen']>(async () => frozen),
    resolveSource: vi.fn<Ports['resolveSource']>(async () => frozen),
    insert: vi.fn<Parameters<typeof bindReleaseCreation>[0]['insert']>(
      async () => 'share',
    ),
    activate: vi.fn<Ports['activate']>(async () => created.settings_revision),
    read: vi.fn(async (): Promise<ResumeShareRecord> => created),
    cancelPending: vi.fn<Ports['cancelPending']>(async () => {}),
  } satisfies Parameters<typeof bindReleaseCreation>[0]
}
