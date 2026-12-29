import type { Extensions } from '@tiptap/core'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { RichFieldMirrorUpdate } from '../../../contracts/rich-text'
import { buildFragmentKey } from './fragment-key'
import { RICH_FIELDS } from './rich-fields'
import { fragmentToHtml, hashRichHtml } from './seed'
import type { RichTextCollabSession } from './yjs-doc'

/**
 * 收集房主 Y.Doc 中已变更的 fragment，与当前表单数据比对后产出最小镜像更新列表。
 */
export function collectHostMirrorUpdates(
  session: RichTextCollabSession,
  dirtyKeys: ReadonlySet<string>,
  currentData: FormDataMap,
  extensions: Extensions,
) {
  // Yjs 与 Automerge 分开传输，尚未收到条目结构的键留给下一次镜像。
  const unmatched = new Set(dirtyKeys)
  const updates: RichFieldMirrorUpdate[] = []

  for (const entry of RICH_FIELDS) {
    for (const { relativePath, html: currentHtml, entryId } of entry.list(
      currentData,
    )) {
      const key = buildFragmentKey(
        entry.sectionKey as string,
        relativePath,
        entryId,
      )

      if (!dirtyKeys.has(key)) {
        continue
      }

      unmatched.delete(key)

      const fragment = session.getFieldFragment(key)
      const nextHtml = fragmentToHtml(fragment, extensions)

      if (hashRichHtml(nextHtml) !== hashRichHtml(currentHtml)) {
        updates.push({
          sectionKey: entry.sectionKey,
          relativePath,
          entryId,
          html: nextHtml,
        })
      }
    }
  }

  return { updates, unmatched }
}
