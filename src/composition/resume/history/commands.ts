import {
  restoreVersion,
  resolveVersionSnapshot,
} from '@/modules/resume/application/restore-version'
import {
  prepareRestore,
  inspectResumeRestore,
  readFrozenVersion,
} from '@/modules/resume/adapters/history/restore'
import { createResumeHistoryVersion } from '@/modules/resume/adapters/history/mutations'
import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'
import { getResumeHistoryResume as readHistory } from '@/modules/resume/adapters/history/queries/resume'
import { bindResumeContentReader } from '@/modules/resume/adapters/supabase/get-by-id'
import { readVersionSnapshot } from '@/modules/resume/adapters/history/queries/versions'

export { createResumeHistoryVersion }

export {
  acknowledgeResumeRestores,
  pendingResumeRestores,
} from '@/modules/resume/adapters/history/restore'

export { freezeShareVersion } from '@/modules/resume/adapters/history/freeze-share-version'

export {
  createNextResumeVersion,
  deleteResumeHistoryVersion,
  prepareHistoryVersionDeletion,
  updateResumeHistoryVersion,
} from '@/modules/resume/adapters/history/mutations'

export function bindResumeHistoryRestore(
  resolveBinding: ResolveTemplateBinding,
) {
  return restoreVersion.bind(null, {
    createResumeSnapshotHash,
    inspectResumeRestore,
    readFrozenVersion,
    resolveBinding,
    prepareRestore,
  })
}

export function bindResumeHistoryReads(resolveBinding: ResolveTemplateBinding) {
  const readContent = bindResumeContentReader(resolveBinding)

  return {
    getResumeHistoryResume: readHistory.bind(null, readContent),
    async getResumeHistoryVersionSnapshot(id: number, resumeId?: string) {
      const source = await readVersionSnapshot(id, resumeId)

      return resolveVersionSnapshot(source, resolveBinding)
    },
  }
}
