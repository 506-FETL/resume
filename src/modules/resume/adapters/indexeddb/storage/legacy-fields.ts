import {
  LEGACY_KEY_MAP,
  migrateVisibility,
} from '../../../contracts/schema/legacy-fields'
import { stableSerialize } from '../../../domain/history/snapshot'
import type { OfflineResumeRecord } from './database'

export const documentAliases = {
  ...LEGACY_KEY_MAP,
  template_binding: 'templateBinding',
}

export function conflictingValues(legacy: unknown, current: unknown) {
  return (
    legacy !== undefined &&
    current !== undefined &&
    stableSerialize(legacy) !== stableSerialize(current)
  )
}

function applyChanges<T extends Record<string, unknown>>(
  stored: T,
  changes: Partial<T>,
  aliases: Record<string, string>,
  conflictMessage?: string,
) {
  const updated = { ...stored, ...changes }

  // 只清除这笔保存确实替换的旧键。保存前就有分歧的旧值仍需保留供核对。
  for (const [legacy, key] of Object.entries(aliases)) {
    if (!Object.hasOwn(stored, legacy) || changes[key] === undefined) continue
    if (conflictingValues(stored[legacy], stored[key])) {
      if (conflictMessage) throw new Error(conflictMessage)

      continue
    }

    delete updated[legacy]
  }

  return updated
}

export function applyOfflineChanges(
  stored: OfflineResumeRecord['data'],
  changes: OfflineResumeRecord['data'],
) {
  const updated = applyChanges(stored, changes, documentAliases)

  if (stored.visibility && changes.visibility) {
    // 编辑器传回完整可见性，未改动的栏目仍用原始记录，避免抹掉新旧键的差异。
    const before: Record<string, boolean> = migrateVisibility(stored.visibility)

    const changed = Object.fromEntries(
      Object.entries(changes.visibility).filter(
        ([key, value]) => before[key] !== value,
      ),
    )

    updated.visibility = applyChanges(
      stored.visibility,
      changed,
      LEGACY_KEY_MAP,
      '新旧栏目显示设置不一致，本次修改未保存，请先核对。',
    )
  }

  return updated
}
