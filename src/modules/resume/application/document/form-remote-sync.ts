import {
  isEntryCollection,
  validEntryIds,
} from '../../contracts/schema/entry-id'

export interface RemoteFieldUpdate {
  entryId?: string
  path: string
  value: unknown
}

export type RemoteFieldArrayOperation =
  | { type: 'append'; path: string; value: unknown }
  | { type: 'remove'; path: string; index: number; entryId?: string }
  | { type: 'order'; path: string; ids: string[]; moves: [number, number][] }

export interface RemoteFormSyncPlan {
  fieldUpdates: RemoteFieldUpdate[]
  fieldArrayOperations: RemoteFieldArrayOperation[]
}

export interface RemoteFormWriter {
  setValue: (
    path: string,
    value: unknown,
    options: {
      shouldDirty: false
      shouldTouch: false
      shouldValidate: false
    },
  ) => unknown
}

export interface RemoteFieldArrayAdapter {
  append: (value: unknown, options: { shouldFocus: false }) => unknown
  remove: (index: number) => unknown
  move?: (from: number, to: number) => unknown
}

export type RemoteFieldArrayAdapters = Record<string, RemoteFieldArrayAdapter>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function joinPath(parent: string, child: string | number) {
  return parent ? `${parent}.${child}` : String(child)
}

export function planRemoteFormSync(
  currentValues: unknown,
  remoteValues: unknown,
  fieldArrayPaths: readonly string[] = [],
  atomicPaths: readonly string[] = [],
  sectionKey?: string,
): RemoteFormSyncPlan {
  const fieldUpdates: RemoteFieldUpdate[] = []
  const fieldArrayOperations: RemoteFieldArrayOperation[] = []
  const fieldArrays = new Set(fieldArrayPaths)
  const atomicFields = new Set(atomicPaths)

  function visit(current: unknown, remote: unknown, path: string) {
    if (Object.is(current, remote)) {
      return
    }

    if (atomicFields.has(path)) {
      if (JSON.stringify(current) !== JSON.stringify(remote))
        fieldUpdates.push({ path, value: remote })

      return
    }

    if (Array.isArray(current) && Array.isArray(remote)) {
      const identified = sectionKey
        ? isEntryCollection(sectionKey, path)
        : fieldArrays.has(path) &&
          [current, remote].some((entries) =>
            entries.some(
              (item) => isRecord(item) && Object.hasOwn(item, 'entryId'),
            ),
          )

      if (identified) {
        if (!validEntryIds(current) || !validEntryIds(remote))
          throw new Error('简历条目标识缺失或重复，请重新加载。')

        const prior = current.map((item) => item.entryId as string)
        const ids = remote.map((item) => item.entryId as string)
        const positions = new Map(prior.map((id, index) => [id, index]))
        const wanted = new Set(ids)

        // 先在原位置补同一条目的字段。Automerge 用标识定位，表单再依次移除、追加和移动。
        const remaining = prior.filter((id) => wanted.has(id))

        for (let index = prior.length - 1; index >= 0; index--) {
          if (!wanted.has(prior[index]))
            fieldArrayOperations.push({
              type: 'remove',
              path,
              index,
              entryId: prior[index],
            })
        }

        remote.forEach((value, index) => {
          const entryId = ids[index]
          const source = positions.get(entryId)

          if (source === undefined) {
            remaining.push(entryId)
            fieldArrayOperations.push({ type: 'append', path, value })

            return
          }

          const start = fieldUpdates.length

          visit(current[source], value, joinPath(path, source))

          for (let i = start; i < fieldUpdates.length; i++)
            fieldUpdates[i].entryId = entryId
        })

        const moves: [number, number][] = []

        ids.forEach((id, to) => {
          if (remaining[to] === id) return

          const from = remaining.indexOf(id, to)

          remaining.splice(to, 0, ...remaining.splice(from, 1))
          moves.push([from, to])
        })

        if (
          moves.length ||
          ids.length !== prior.length ||
          ids.some((id, i) => id !== prior[i])
        )
          fieldArrayOperations.push({ type: 'order', path, ids, moves })

        return
      }

      if (fieldArrays.has(path)) {
        const retainedLength = Math.min(current.length, remote.length)

        for (let index = 0; index < retainedLength; index += 1) {
          visit(current[index], remote[index], joinPath(path, index))
        }

        for (let index = current.length; index < remote.length; index += 1) {
          fieldArrayOperations.push({
            type: 'append',
            path,
            value: remote[index],
          })
        }

        for (
          let index = current.length - 1;
          index >= remote.length;
          index -= 1
        ) {
          fieldArrayOperations.push({
            type: 'remove',
            path,
            index,
          })
        }

        return
      }

      if (current.length !== remote.length) {
        fieldUpdates.push({ path, value: remote })

        return
      }

      remote.forEach((value, index) => {
        visit(current[index], value, joinPath(path, index))
      })

      return
    }

    if (isRecord(current) && isRecord(remote)) {
      const keys = new Set([...Object.keys(current), ...Object.keys(remote)])

      keys.forEach((key) => {
        visit(current[key], remote[key], joinPath(path, key))
      })

      return
    }

    fieldUpdates.push({ path, value: remote })
  }

  visit(currentValues, remoteValues, '')

  return {
    fieldUpdates,
    fieldArrayOperations,
  }
}

export function applyRemoteFormSyncPlan(
  plan: RemoteFormSyncPlan,
  form: RemoteFormWriter,
  fieldArrays: RemoteFieldArrayAdapters = {},
) {
  plan.fieldUpdates.forEach(({ path, value }) => {
    form.setValue(path, value, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    })
  })

  plan.fieldArrayOperations.forEach((operation) => {
    const adapter = fieldArrays[operation.path]

    if (!adapter) {
      throw new Error(
        `Missing remote field array adapter for "${operation.path}"`,
      )
    }

    if (operation.type === 'append') {
      adapter.append(operation.value, { shouldFocus: false })

      return
    }

    if (operation.type === 'order') {
      for (const [from, to] of operation.moves) {
        if (!adapter.move) throw new Error('缺少条目排序操作')

        adapter.move(from, to)
      }

      return
    }

    adapter.remove(operation.index)
  })
}
