import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type {
  ResumeDeletionTarget,
  ResumeDeletionReceipt,
} from '@/modules/resume/contracts/deletion'
import type { ResumeMetaPatch } from './access'

interface WritePorts {
  isOffline: (id: string) => boolean
  checkLocal: (id: string) => Promise<unknown>
  updateLocal: (
    id: string,
    patch: ResumeMetaPatch,
    original: ResumeMetaPatch,
  ) => Promise<unknown>
  updateCloud: (
    id: string,
    patch: ResumeMetaPatch,
    original: ResumeMetaPatch,
  ) => Promise<unknown>
}

export function createLibraryCommands(ports: WritePorts) {
  return {
    async updateAccessibleResumeMeta(
      id: string,
      patch: ResumeMetaPatch,
      original: ResumeMetaPatch,
    ) {
      if (ports.isOffline(id)) {
        await ports.checkLocal(id)
        await ports.updateLocal(id, patch, original)

        return
      }

      await ports.updateCloud(id, patch, original)
    },
  }
}

interface RemovalPorts {
  ownerId: string | null
  current: () => boolean
  syncing: (id: string) => boolean
  removeLocal: (
    targets: ResumeDeletionTarget[],
    available: (id: string) => boolean,
  ) => Promise<ResumeDeletionReceipt[]>
  removeCloud: (
    owner: string,
    targets: ResumeDeletionTarget[],
    current: () => boolean,
  ) => Promise<ResumeDeletionReceipt[]>
}

export async function deleteConfirmedResumes(
  targets: ResumeDeletionTarget[],
  ports: RemovalPorts,
): Promise<ResumeDeletionReceipt[]> {
  const local: ResumeDeletionTarget[] = []
  const cloud: ResumeDeletionTarget[] = []
  const results = new Map<string, ResumeDeletionReceipt>()

  for (const target of targets) {
    if (results.has(target.id)) throw new Error('同一份简历不能重复删除')

    results.set(target.id, { id: target.id, status: 'unavailable' })

    if (isOfflineResumeId(target.id)) local.push(target)
    else if (target.revision && target.impact) cloud.push(target)
  }

  async function removeBatch(
    items: ResumeDeletionTarget[],
    commit: () => Promise<ResumeDeletionReceipt[]>,
  ) {
    if (!items.length || !ports.current()) return

    try {
      const receipts = await commit()

      for (const receipt of receipts) results.set(receipt.id, receipt)
    } catch {
      for (const { id } of items) results.set(id, { id, status: 'unknown' })
    }
  }

  const { ownerId } = ports

  await Promise.all([
    removeBatch(local, () =>
      ports.removeLocal(local, (id) => ports.current() && !ports.syncing(id)),
    ),
    ownerId &&
      removeBatch(cloud, () =>
        ports.removeCloud(ownerId, cloud, ports.current),
      ),
  ])

  return [...results.values()]
}
