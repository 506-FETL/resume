import get from 'es-toolkit/compat/get'
import isEqual from 'es-toolkit/compat/isEqual'
import toPath from 'es-toolkit/compat/toPath'
import { matchesEntryTarget } from '../contracts/schema/entry-id'
import { FORM_DATA_KEYS } from '../contracts/fields'

export interface ResumeFieldEdit {
  path: string
  before: unknown
  after: unknown
  expectedEntryId?: string
  expectedFieldLabel?: string
}

export function planFieldEdits(edits: ResumeFieldEdit[]) {
  if (!edits.length) throw new Error('没有可应用的修复建议')

  const fields = edits.map(({ path, ...change }) => ({
    ...change,
    path: toPath(path),
  }))

  const sections = new Set(fields.map(({ path }) => path[0]))
  const keys = FORM_DATA_KEYS.filter((key) => sections.has(key))

  if (keys.length !== sections.size) throw new Error('建议指向的简历栏目无效')

  // 正文、协作文档及离线记录需要分别比对当前值。整批核实后才能开始写入。
  function pending(source: object) {
    return fields.filter(
      ({ path, before, after, expectedEntryId, expectedFieldLabel }) => {
        if (
          !matchesEntryTarget(source, path, expectedEntryId, expectedFieldLabel)
        )
          throw new Error('经历已变化，请刷新简历后再试')

        const current = get(source, path) ?? null

        if (isEqual(current, after)) return false
        if (!isEqual(current, before))
          throw new Error('要修改的字段已发生变化，请重新检测后再应用')

        return true
      },
    )
  }

  return { keys, pending }
}

export type FieldEditPlan = ReturnType<typeof planFieldEdits>
