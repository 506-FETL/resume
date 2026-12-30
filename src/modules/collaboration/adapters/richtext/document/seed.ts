import { DOMParser, type Schema } from '@tiptap/pm/model'
import type { XmlFragment } from 'yjs'
import { elementFromString, getHTMLFromFragment } from '@tiptap/core'
import {
  prosemirrorToYXmlFragment,
  yXmlFragmentToProsemirrorJSON,
} from '@tiptap/y-tiptap'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import { buildFragmentKey } from './fragment-key'
import { RICH_FIELDS } from './rich-fields'

/**
 * 在单个 Yjs 事务中用新 HTML 原子替换整个 fragment（用于外部写入同步及离线差异重建）。
 */
export function replaceFragmentFromHtml(
  fragment: XmlFragment,
  html: string,
  schema: Schema,
  origin?: unknown,
): void {
  const trimmed = html.trim()

  const doc = trimmed
    ? DOMParser.fromSchema(schema).parse(elementFromString(trimmed))
    : null

  fragment.doc?.transact(() => {
    if (fragment.length > 0) {
      fragment.delete(0, fragment.length)
    }

    if (doc) prosemirrorToYXmlFragment(doc, fragment)
  }, origin)
}

/**
 * 把 Yjs fragment 转为 HTML 字符串（供房主文档级单写者镜像回写 Automerge）。
 */
export function fragmentToHtml(fragment: XmlFragment, schema: Schema): string {
  if (fragment.length === 0) {
    return ''
  }

  const json = yXmlFragmentToProsemirrorJSON(fragment)

  return getHTMLFromFragment(schema.nodeFromJSON(json).content, schema)
}

/**
 * 轻量同步哈希（双路 FNV-1a 64-bit hex），用于比对持久化 Yjs 与当前表单 HTML 是否有独立修改。
 */
export function hashRichHtml(html: string): string {
  let normalized = (html ?? '').trim()

  if (normalized && typeof document !== 'undefined') {
    // template 内容不会挂到页面上，序列化可统一不同写法的同一字符实体。
    const template = document.createElement('template')

    template.innerHTML = normalized
    normalized = template.innerHTML
  }
  if (/^<p>\s*(?:<br\s*\/?>)?\s*<\/p>$/i.test(normalized)) normalized = ''

  let h1 = 0x811c9dc5
  let h2 = 0x84222325

  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i)

    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code ^ (i & 0xff)
    h2 = Math.imul(h2, 0x01000193)
  }

  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

export function computeRichFieldHashes(
  data: FormDataMap,
): Record<string, string> {
  const hashes: Record<string, string> = {}

  for (const entry of RICH_FIELDS) {
    for (const { relativePath, html, entryId } of entry.list(data)) {
      const key = buildFragmentKey(
        entry.sectionKey as string,
        relativePath,
        entryId,
      )

      hashes[key] = hashRichHtml(html)
    }
  }

  return hashes
}
