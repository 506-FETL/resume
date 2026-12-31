import { ResumeNotFoundError } from '../contracts/identity'
import type { PersistedResumeSnapshot } from '../contracts/schema/persisted'
import type { ResumeAppearancePatch } from '../contracts/schema/config/appearance'
import {
  collectMissingResumeEntryIdPatches,
  type ResumeEntryIdPatch,
} from '../contracts/schema/entry-id'
import {
  mapSourceToPersistedSnapshot,
  mergeSnapshotAppearance,
} from '../domain/snapshot'

export interface CloudAppearance {
  resumeExists: boolean | null
  updatedAt: string | null
  displayName: string | null
  parentResumeId: string | null
  appearance: ResumeAppearancePatch | null
}

interface DocumentInputs<Editor, Saved> {
  source: 'owner' | 'collaboration'
  loadEditor(): Promise<Editor>
  readAppearance(): Promise<CloudAppearance>
  readPersisted(): Promise<Saved>
}

export async function prepareCloudDocument<Editor, Saved>({
  source,
  loadEditor,
  readAppearance,
  readPersisted,
}: DocumentInputs<Editor, Saved>) {
  // 协作已由授权引导提供内容，绝不回退到所有者的文档或外观。
  const owner = source === 'owner'

  const pending = Promise.allSettled([
    owner ? readPersisted() : undefined,
    loadEditor(),
  ])

  const appearance = owner ? await readAppearance() : null

  if (appearance?.resumeExists === false) throw new ResumeNotFoundError()

  const [saved, editor] = await pending

  if (saved.status === 'rejected') throw saved.reason
  if (editor.status === 'rejected')
    throw new Error('简历编辑组件加载失败，请重试', { cause: editor.reason })

  return { editor: editor.value, saved: saved.value, appearance }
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

  return {
    snapshot: appearance?.appearance
      ? mergeSnapshotAppearance(snapshot, appearance.appearance)
      : snapshot,
    hasCloudAppearance: !!appearance?.appearance,
    documentDisplayName: appearance?.displayName ?? null,
    documentUpdatedAt: appearance?.updatedAt ?? null,
    documentParentResumeId: appearance?.parentResumeId ?? null,
    requiresSave: patches.length > 0 && appearance !== null,
  }
}
