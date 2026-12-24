import type { WriteDeps } from './apply-write-ops.core'
import type { WriteOp } from '@/modules/resume/application/document/write-plan'
import { next as Automerge } from '@automerge/automerge'
import { setLeaf } from '@/modules/resume/application/document/set-leaf'
import { applyWriteOps } from './apply-write-ops.core'

/**
 * 组装真实写依赖：Automerge `next.updateText`（字符级合并）+ 项目 `setLeaf`（原子赋值）。
 */
const defaultDeps: WriteDeps = {
  updateText: (doc, path, value) => Automerge.updateText(doc, path, value),
  setLeaf,
}

/** 在 `docHandle.change` 回调内，用真实依赖应用字段级写操作。 */
export function applyWriteOpsDefault(doc: object, ops: WriteOp[]): void {
  applyWriteOps(doc, ops, defaultDeps)
}
