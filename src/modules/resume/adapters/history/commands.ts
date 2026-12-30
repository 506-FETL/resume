import {
  restoreVersion,
  resolveVersionSnapshot,
} from '@/modules/resume/application/restore-version'
import {
  prepareRestore,
  readFrozenVersion,
} from '@/modules/resume/adapters/history/restore'
import { createResumeHistoryVersion } from '@/modules/resume/adapters/history/mutations'
import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'
import { getResumeHistoryResume as readHistory } from '@/modules/resume/adapters/history/queries/resume'
import { readVersionSnapshot } from '@/modules/resume/adapters/history/queries/versions'

export { createResumeHistoryVersion }

export {
  createNextResumeVersion,
  deleteResumeHistoryVersion,
  readHistoryDeletionSummary,
  updateResumeHistoryVersion,
} from '@/modules/resume/adapters/history/mutations'

export function bindResumeHistoryRestore(
  resolveBinding: ResolveTemplateBinding,
) {
  return restoreVersion.bind(null, {
    createResumeSnapshotHash,
    readFrozenVersion,
    resolveBinding,
    prepareRestore,
  })
}

export function bindResumeHistoryReads(resolveBinding: ResolveTemplateBinding) {
  return {
    getResumeHistoryResume: readHistory,
    async getResumeHistoryVersionSnapshot(id: number, resumeId?: string) {
      const source = await readVersionSnapshot(id, resumeId)

      return resolveVersionSnapshot(source, resolveBinding)
    },
  }
}
