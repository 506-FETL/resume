import type { UploadCommand, UploadOperation } from '../contracts/upload'

// 换版沿用原名。仅在主动改名时，把用户看到的名称作为写入条件。
export function archiveTitle(
  sourceId: string | undefined,
  input: string,
  original?: string,
) {
  const name = input.trim().slice(0, 160) || (original ?? '职业背景与经历')

  const expectedName =
    sourceId && original && name !== original ? original : undefined

  return { name, expectedName }
}

export function archiveCommand(
  operation: UploadOperation,
  sourceId: string | undefined,
  draft: {
    name: string
    expectedRevision?: string
  } & (
    | { file: File; text?: never; expectedName?: never }
    | { text: string; file?: never; expectedName?: string }
  ),
): UploadCommand {
  const { name, expectedRevision, expectedName } = draft
  const content = draft.file ? { file: draft.file } : { text: draft.text }

  if (sourceId === undefined)
    return { ...operation, ...content, name, target: 'create' }
  if (!expectedRevision)
    throw new Error('未能确认资料当前版本，请刷新后重新选择。')

  const version = { ...operation, name, sourceId, expectedRevision }

  if (!draft.file && expectedName !== undefined)
    return {
      ...version,
      target: 'replace-and-rename',
      text: draft.text,
      expectedName,
    }

  return { ...version, ...content, target: 'replace' }
}
