import type { CreationPhase, FrozenVersion } from '../contracts/publication'
import type { ResolvedResumeShareRelease } from '../contracts/share.types'

export interface CreationReceipt {
  resumeId: string
  jobId?: string
  frozen?: FrozenVersion
  phase: CreationPhase
  token?: string
  intent?: string
  detached?: boolean
  requiresActivation?: boolean
  target?: Pick<
    ResolvedResumeShareRelease,
    'versionId' | 'source' | 'documentRevision'
  >
}

// 每个账户代次单独保留未完成回执。只保留核实所需的标识，不保存密码和简历正文。
export function createCreationJournal() {
  const receipts = new Set<CreationReceipt>()
  const protectedTokens = new Map<string, string | undefined>()

  return {
    removed(token: string) {
      protectedTokens.delete(token)

      for (const receipt of receipts) {
        if (receipt.token !== token) continue

        receipt.phase = 'removed'
        receipts.delete(receipt)
      }
    },
    protect(token: string, id?: string) {
      protectedTokens.set(token, id)
    },
    needsPassword(id: string, token?: string) {
      return (
        (token && protectedTokens.has(token)) ||
        Array.from(protectedTokens.values()).includes(id)
      )
    },
    releasePasswordLock(token: string) {
      protectedTokens.delete(token)
    },
    find(
      resumeId: string,
      jobId: string | undefined,
      versionId: number | undefined,
    ) {
      return Array.from(receipts).find(
        (receipt) =>
          receipt.resumeId === resumeId &&
          (versionId === undefined
            ? receipt.frozen && !receipt.detached && receipt.jobId === jobId
            : (receipt.frozen?.versionId ?? receipt.target?.versionId) ===
              versionId),
      )
    },
    remember(receipt: CreationReceipt) {
      receipts.add(receipt)
    },
    finish(receipt: CreationReceipt) {
      receipts.delete(receipt)
    },
  }
}
