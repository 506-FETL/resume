import type { Node as TiptapNode } from '@tiptap/pm/model'
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'

/**
 * Checks if a mark exists in the editor schema
 * @param markName - The name of the mark to check
 * @param editor - The editor instance
 * @returns boolean indicating if the mark exists in the schema
 */
export function isMarkInSchema(
  markName: string,
  editor: Editor | null,
): boolean {
  if (!editor?.schema) return false

  return editor.schema.spec.marks.get(markName) !== undefined
}

/**
 * Checks if a node exists in the editor schema
 * @param nodeName - The name of the node to check
 * @param editor - The editor instance
 * @returns boolean indicating if the node exists in the schema
 */
export function isNodeInSchema(
  nodeName: string,
  editor: Editor | null,
): boolean {
  if (!editor?.schema) return false

  return editor.schema.spec.nodes.get(nodeName) !== undefined
}

/**
 * Moves the focus to the next node in the editor
 * @param editor - The editor instance
 * @returns boolean indicating if the focus was moved
 */
export function focusNextNode(editor: Editor) {
  const { state, view } = editor
  const { doc, selection } = state

  const nextSel = Selection.findFrom(selection.$to, 1, true)

  if (nextSel) {
    view.dispatch(state.tr.setSelection(nextSel).scrollIntoView())

    return true
  }

  const paragraphType = state.schema.nodes.paragraph

  if (!paragraphType) {
    console.warn('No paragraph node type found in schema.')

    return false
  }

  const end = doc.content.size
  const para = paragraphType.create()
  let tr = state.tr.insert(end, para)

  // Place the selection inside the new paragraph
  const $inside = tr.doc.resolve(end + 1)

  tr = tr.setSelection(TextSelection.near($inside)).scrollIntoView()
  view.dispatch(tr)

  return true
}

export function isValidPosition(pos: number | null | undefined): pos is number {
  return typeof pos === 'number' && Number.isInteger(pos) && pos >= 0
}

/**
 * Checks if one or more extensions are registered in the Tiptap editor.
 * @param editor - The Tiptap editor instance
 * @param extensionNames - A single extension name or an array of names to check
 * @returns True if at least one of the extensions is available, false otherwise
 */
export function isExtensionAvailable(
  editor: Editor | null,
  extensionNames: string | string[],
): boolean {
  if (!editor) return false

  const names = Array.isArray(extensionNames)
    ? extensionNames
    : [extensionNames]

  const found = names.some((name) =>
    editor.extensionManager.extensions.some((ext) => ext.name === name),
  )

  if (!found) {
    console.warn(
      `None of the extensions [${names.join(', ')}] were found in the editor schema. Ensure they are included in the editor configuration.`,
    )
  }

  return found
}

export function findNodePosition({
  editor,
  node,
  nodePos,
}: {
  editor: Editor | null
  node?: TiptapNode | null
  nodePos?: number | null
}): { pos: number; node: TiptapNode } | null {
  const doc = editor?.state.doc

  if (!doc) return null

  if (node) {
    let position = -1

    doc.descendants((current, pos) => {
      if (current === node) position = pos

      return position === -1
    })

    if (position !== -1) return { pos: position, node }
  }

  if (!isValidPosition(nodePos) || nodePos >= doc.content.size) return null

  const atPosition = doc.nodeAt(nodePos)

  return atPosition ? { pos: nodePos, node: atPosition } : null
}

/**
 * Checks if the current selection in the editor is a node selection of specified types
 * @param editor The Tiptap editor instance
 * @param types An array of node type names to check against
 * @returns boolean indicating if the selected node matches any of the specified types
 */
export function isNodeTypeSelected(
  editor: Editor | null,
  types: string[] = [],
): boolean {
  if (!editor || !editor.state.selection) return false

  const { state } = editor
  const { selection } = state

  if (selection.empty) return false

  if (selection instanceof NodeSelection) {
    const node = selection.node

    return node ? types.includes(node.type.name) : false
  }

  return false
}
