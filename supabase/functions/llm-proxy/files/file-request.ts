import { isRecord } from '../protocol/values.ts'

const UUID =
  /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/iu

export interface FileSource {
  sourceId: string
  versionId: string
}

export interface ExperienceFiles {
  conversationId: string
  userMessageId?: string
  sources: FileSource[]
}

export function isExperienceFiles(value: unknown): value is ExperienceFiles {
  if (
    !isRecord(value) ||
    typeof value.conversationId !== 'string' ||
    !UUID.test(value.conversationId) ||
    (value.userMessageId !== undefined &&
      (typeof value.userMessageId !== 'string' ||
        !UUID.test(value.userMessageId))) ||
    !Array.isArray(value.sources) ||
    !value.sources.length ||
    value.sources.length > 20
  )
    return false

  const versions = new Set<string>()

  return value.sources.every((source) => {
    if (
      !isRecord(source) ||
      typeof source.sourceId !== 'string' ||
      !UUID.test(source.sourceId) ||
      typeof source.versionId !== 'string' ||
      !UUID.test(source.versionId) ||
      versions.has(source.versionId)
    )
      return false

    versions.add(source.versionId)

    return true
  })
}

export const MAX_IMAGE_DATA_BYTES = 6 * 1024 * 1024

// 上游文件 ID 在供应商账号内共享，只有代理可以构造 file 块。
export function validateContent(
  messages: Record<string, unknown>[],
  files: boolean,
) {
  const lastUser = messages.findLastIndex((message) => message.role === 'user')
  let imageBytes = 0

  if (files && lastUser < 0) return null

  for (const [index, message] of messages.entries()) {
    const content = message.content

    if (
      typeof content === 'string' ||
      (content == null && message.role === 'assistant')
    )
      continue
    if (!Array.isArray(content)) return null

    for (const part of content) {
      if (!isRecord(part)) return null
      if (
        part.type === 'text' &&
        typeof part.text === 'string' &&
        Object.keys(part).length === 2
      )
        continue
      if (
        !files ||
        index !== lastUser ||
        part.type !== 'image_url' ||
        !isRecord(part.image_url) ||
        Object.keys(part).length !== 2 ||
        Object.keys(part.image_url).length !== 1
      )
        return null

      const url = part.image_url.url

      if (
        typeof url !== 'string' ||
        !/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[a-z\d+/]*={0,2}$/iu.test(
          url,
        )
      )
        return null

      imageBytes += url.length

      if (imageBytes > MAX_IMAGE_DATA_BYTES) return null
    }
  }

  return { imageBytes, lastUser }
}

export class FileInputError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
