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
    target: ResumeDeletionTarget,
    current: () => boolean,
  ) => Promise<ResumeDeletionReceipt>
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

  async function removeLocal() {
    // 删除父稿会终止生成并推进子稿修订。先处理选中的生成稿，冲突时保留其父稿。
    local.sort((a, b) => Number(!!b.generatingFor) - Number(!!a.generatingFor))

    const blocked = new Set<string>()

    for (const target of local) {
      const { id, generatingFor } = target
      const current = () => ports.current() && !ports.syncing(id)

      if (blocked.has(id)) results.set(id, { id, status: 'changed' })
      else if (target.revision && current()) {
        try {
          results.set(id, await ports.removeLocal(target, current))
        } catch {
          results.set(id, { id, status: 'unknown' })
        }
      }
      if (generatingFor && results.get(id)?.status !== 'removed')
        blocked.add(generatingFor)
    }
  }

  async function removeCloud() {
    if (!ports.ownerId || !ports.current() || !cloud.length) return

    // 与分页显示解耦，用户一次确认的父稿和派生稿须共同判断。
    try {
      const receipts = await ports.removeCloud(
        ports.ownerId,
        cloud,
        ports.current,
      )

      for (const receipt of receipts) results.set(receipt.id, receipt)
    } catch {
      for (const { id } of cloud) results.set(id, { id, status: 'unknown' })
    }
  }

  await Promise.all([removeLocal(), removeCloud()])

  return [...results.values()]
}
