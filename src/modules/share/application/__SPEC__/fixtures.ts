import { vi } from 'vitest'
import { share } from '@/modules/share/flows/__SPEC__/fixtures'
import type {
  ResolvedResumeShareRelease,
  ResumeShareRecord,
  ResumeShareSnapshotSource,
} from '../../contracts/share.types'
import type { bindReleaseCreation, CreationContext } from '../create-release'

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
    pendingCreations: new Map(),
    invalidateVersions: vi.fn(),
  }
}

type Ports = Parameters<typeof bindReleaseCreation>[0]

export function creationPorts() {
  return {
    readJob: vi.fn(async () => ({
      id: 'job',
      company: '公司',
      resumeId: 'resume',
    })),
    freeze: vi.fn<Ports['freeze']>(async (_, versionName) => ({
      ...frozen,
      freeze: { snapshot: source.snapshot, versionName },
    })),
    issueToken: vi.fn(() => 'fixture'),
    issueOperationId: vi.fn(() => crypto.randomUUID()),
    resolveSource: vi.fn<Ports['resolveSource']>(async () => frozen),
    insert: vi.fn<Ports['insert']>(async (_, __, policy) => ({
      ...created,
      token: policy.token,
      has_password: Boolean(policy.password),
      label: policy.label,
    })),
  } satisfies Parameters<typeof bindReleaseCreation>[0]
}
