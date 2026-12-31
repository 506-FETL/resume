import { LEGACY_KEY_MAP } from '../../../contracts/schema/legacy-fields'
import type { OfflineResumeRecord } from './database'

export const documentAliases = {
  ...LEGACY_KEY_MAP,
  template_binding: 'templateBinding',
}

export function applyOfflineChanges(
  stored: OfflineResumeRecord['data'],
  changes: OfflineResumeRecord['data'],
) {
  const updated = { ...stored, ...changes }

  // 部分保存只移除这次写入已替代的旧键，其他旧栏目不动。
  for (const [legacy, key] of Object.entries(documentAliases))
    if (Object.hasOwn(changes, key)) Reflect.deleteProperty(updated, legacy)

  return updated
}
