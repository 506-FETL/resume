import { ResumeNotFoundError } from '../contracts/identity'
import type { PersistedResumeSnapshot } from '../contracts/schema/persisted'
import type { ResumeAppearancePatch } from '../contracts/schema/config/appearance'
import {
  collectMissingResumeEntryIdPatches,
  hasCompleteResumeEntryIds,
  type ResumeEntryIdPatch,
} from '../contracts/schema/entry-id'
import {
  hasPersistedAppearance,
  mapSourceToPersistedSnapshot,
  mergeSnapshotAppearance,
} from '../domain/snapshot'

export interface CloudAppearance {
  status: 'present' | 'missing' | 'error'
  resumeExists: boolean | null
  updatedAt: string | null
  displayName: string | null
  parentResumeId: string | null
  appearance: ResumeAppearancePatch | null
}

interface DocumentInputs<Editor, Saved> {
  source: 'owner' | 'collaboration'
  assertCurrent(): void
  loadEditor(): Promise<Editor>
  readAppearance(): Promise<CloudAppearance>
  readPersisted(): Promise<Saved>
  takeCreation():
    | { updatedAt: string; snapshot: Partial<PersistedResumeSnapshot> }
    | undefined
}

function settle<T>(request: Promise<T>) {
  return request.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  )
}

export async function prepareCloudDocument<Editor, Saved>({
  source,
  assertCurrent,
  loadEditor,
  readAppearance,
  readPersisted,
  takeCreation,
}: DocumentInputs<Editor, Saved>) {
  // 协作已由授权引导提供内容，绝不回退到所有者的文档或外观。
  const owner = source === 'owner'
  const created = owner ? takeCreation() : undefined
  const pendingSnapshot = owner ? settle(readPersisted()) : null
  const pendingEditor = settle(loadEditor())
  const appearance = owner ? await readAppearance() : null

  assertCurrent()

  if (appearance?.resumeExists === false) throw new ResumeNotFoundError()

  const saved = await pendingSnapshot

  assertCurrent()

  if (saved && !saved.ok) throw saved.error

  const editor = await pendingEditor

  assertCurrent()

  if (!editor.ok)
    throw new Error('简历编辑组件加载失败，请重试', { cause: editor.error })

  return {
    editor: editor.value,
    saved: saved?.value,
    appearance,
    initial:
      created && created.updatedAt === appearance?.updatedAt
        ? created.snapshot
        : undefined,
  }
}

export function projectOpenedDocument(
  appearance: CloudAppearance | null,
  read: () => Partial<PersistedResumeSnapshot> | undefined,
  patch: (patches: ResumeEntryIdPatch[]) => void,
) {
  const initial = read()
  let snapshot = mapSourceToPersistedSnapshot(initial)
  const patches = collectMissingResumeEntryIdPatches(initial, snapshot)

  if (patches.length > 0) {
    patch(patches)
    snapshot = mapSourceToPersistedSnapshot(read())
  }

  const doc = read()
  const docHasPersistedAppearance = hasPersistedAppearance(doc)
  const hasCloudAppearance = appearance?.status === 'present'

  return {
    snapshot: hasCloudAppearance
      ? mergeSnapshotAppearance(snapshot, appearance.appearance)
      : snapshot,
    hasPersistedAppearance: hasCloudAppearance || docHasPersistedAppearance,
    docHasPersistedAppearance,
    cloudAppearanceStatus: appearance?.status ?? ('not_applicable' as const),
    documentDisplayName: appearance?.displayName ?? null,
    documentUpdatedAt: appearance?.updatedAt ?? null,
    documentParentResumeId: appearance?.parentResumeId ?? null,
    entryIdMigrationReady:
      patches.length === 0 && hasCompleteResumeEntryIds(doc),
    requiresSave: patches.length > 0 && appearance !== null,
  }
}
