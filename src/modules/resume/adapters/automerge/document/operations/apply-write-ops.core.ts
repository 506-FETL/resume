import type { WriteOp } from '@/modules/resume/application/document/write-plan'

/**
 * 写操作执行器的可注入依赖。
 *
 * `updateText` 与 `setLeaf` 从外部注入，使本模块**不 import 任何 `@/` 别名或 Automerge**，
 * 可独立验证操作分发。真实依赖在 `apply-write-ops.ts` 组装。
 */
export interface WriteDeps {
  updateText: (doc: object, path: (string | number)[], value: string) => void
  setLeaf: (doc: object, path: (string | number)[], value: unknown) => void
}

// Automerge 的代理按读取动作提供列表方法，不能用 in 判断方法是否存在。
type DocumentList = {
  push?: (value: unknown) => void
  deleteAt?: (index: number) => void
  splice?: (index: number, count: number) => void
}

/** 按完整 Prop 路径解引用文档节点。 */
export function getIn(doc: object, path: (string | number)[]): unknown {
  let cur: unknown = doc

  for (const key of path) {
    if (cur == null) {
      return undefined
    }

    cur = (cur as Record<string, unknown>)[key]
  }

  return cur
}

/**
 * 把一组字段级写操作应用到 Automerge 文档（在 `docHandle.change` 回调内调用）。
 *
 * - `updateText`：目标当前为字符串 → 字符级合并；否则回退 `setLeaf`（spec §5 兜底）。
 * - `setLeaf`：原子赋值（富文本 / 枚举 / 日期 / number 等）。
 * - `arrayPush` / `arrayDeleteAt`：追加新对象或删除目标行。
 */
export function applyWriteOps(
  doc: object,
  ops: WriteOp[],
  deps: WriteDeps,
): void {
  for (const operation of ops) {
    let op = operation

    if (operation.entryId) {
      const [section, collection] = operation.path
      const items = getIn(doc, [section, collection])

      if (!Array.isArray(items)) throw new Error('经历已变化，请重新加载。')

      const index = items.findIndex(
        (item: { entryId: string }) => item.entryId === operation.entryId,
      )

      if (index < 0) throw new Error('经历已变化，请重新加载。')
      if (operation.kind === 'arrayDeleteAt') op = { ...operation, index }
      else
        op = {
          ...operation,
          path: [section, collection, index, ...operation.path.slice(3)],
        }
    }

    switch (op.kind) {
      case 'entryOrder': {
        // 不重建已有行。并发文本仍写入原 Automerge 对象，排序只影响读取。
        deps.setLeaf(doc, [op.path[0], '_entryOrder'], op.ids)
        break
      }

      case 'updateText': {
        const current = getIn(doc, op.path)

        if (typeof current === 'string') {
          deps.updateText(doc, op.path, op.value)
        } else {
          deps.setLeaf(doc, op.path, op.value)
        }

        break
      }

      case 'setLeaf': {
        // Automerge 不接受 undefined（会抛错并使整个 change 事务失败）。
        // 与旧的 applyPatch/sanitizeDeep 行为一致：跳过 undefined。
        if (op.value !== undefined) {
          deps.setLeaf(doc, op.path, op.value)
        } else if (op.entryId) {
          const parent = getIn(doc, op.path.slice(0, -1)) as Record<
            string,
            unknown
          >

          if (parent) delete parent[op.path.at(-1)!]
        }

        break
      }

      case 'arrayPush': {
        let arr = getIn(doc, op.path) as DocumentList | undefined

        if (arr == null) {
          // 全新简历 / 从未编辑过的 section：父数组尚未物化。
          // 先用 setLeaf 建出空数组（会一并建出缺失的 section 对象），再 push，
          // 否则结构操作会静默丢失（回归自旧的整段数组写入）。
          deps.setLeaf(doc, op.path, [])
          arr = getIn(doc, op.path) as DocumentList | undefined
        }
        if (typeof arr?.push === 'function') {
          arr.push(op.value)
        }

        break
      }

      case 'arrayDeleteAt': {
        const arr = getIn(doc, op.path) as DocumentList | undefined

        if (!arr) {
          break
        }
        if (typeof arr.deleteAt === 'function') {
          arr.deleteAt(op.index)
        } else if (typeof arr.splice === 'function') {
          arr.splice(op.index, 1)
        }

        break
      }
    }
  }
}
