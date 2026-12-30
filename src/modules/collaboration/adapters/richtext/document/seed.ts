import { DOMParser, type Schema } from '@tiptap/pm/model'
import type { XmlFragment } from 'yjs'
import { elementFromString, getHTMLFromFragment } from '@tiptap/core'
import {
  prosemirrorToYXmlFragment,
  yXmlFragmentToProsemirrorJSON,
} from '@tiptap/y-tiptap'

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

export function normalizedHtml(html: string) {
  return html.trim().replace(/^<p>\s*(?:<br\s*\/?>)?\s*<\/p>$/i, '')
}
