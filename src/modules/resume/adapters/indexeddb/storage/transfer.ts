import type { OfflineResumeRecord } from './database'
import { RENDER_FIELDS } from '../../../contracts/persisted-fields'
import {
  LEGACY_KEY_MAP,
  migrateOrder,
} from '../../../contracts/schema/legacy-fields'
import { conflictingValues, documentAliases } from './legacy-fields'

function renameFields(
  fields: Record<string, unknown>,
  names: Record<string, string>,
) {
  for (const [legacy, key] of Object.entries(names)) {
    if (!Object.hasOwn(fields, legacy)) continue

    if (conflictingValues(fields[legacy], fields[key]))
      throw new Error('新旧字段内容不同，已保留本地简历，请先核对')

    if (fields[key] === undefined) fields[key] = fields[legacy]

    delete fields[legacy]
  }
}

const documentFields = new Set<string>([...RENDER_FIELDS, 'templateBinding'])

// 只迁移存储键，不能用编辑器默认值或新条目 ID 替换旧稿中的实际内容。
export function offlineTransferData(source: OfflineResumeRecord['data']) {
  const data = { ...source }

  renameFields(data, documentAliases)

  if (Object.keys(data).some((key) => !documentFields.has(key)))
    throw new Error('简历含有无法同步的字段，已保留本地简历')

  if (data.order != null) {
    if (
      !Array.isArray(data.order) ||
      data.order.some((key) => typeof key !== 'string')
    )
      throw new Error('栏目顺序无法识别，已保留本地简历')

    data.order = migrateOrder(data.order)
  }
  if (data.visibility != null) {
    if (
      typeof data.visibility !== 'object' ||
      Array.isArray(data.visibility) ||
      Object.values(data.visibility).some((value) => typeof value !== 'boolean')
    )
      throw new Error('栏目可见性无法识别，已保留本地简历')

    data.visibility = { ...data.visibility }
    renameFields(data.visibility, LEGACY_KEY_MAP)
  }

  return data
}
