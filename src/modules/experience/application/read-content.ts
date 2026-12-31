import type { ExperienceSourceReadResult } from '../contracts/types'
import type {
  ExperienceFileContent,
  ExperienceContentResult,
  ReadExperienceContent,
  ReadExperienceOptions,
  MaterialReader,
} from '../contracts/content'

export type { ExperienceContentResult } from '../contracts/content'

interface ContentPorts {
  snapshot: () => MaterialReader
  parse: (blob: Blob, fileName: string) => Promise<ExperienceFileContent>
}

export function createContentReader({
  snapshot,
  parse,
}: ContentPorts): ReadExperienceContent {
  const contents = new WeakMap<Blob, Promise<ExperienceFileContent>>()

  async function readExperienceContent(
    options: ReadExperienceOptions,
  ): Promise<ExperienceContentResult> {
    const { sourceId, versionId, offset = 0, limit = 20, blockIds } = options
    const state = snapshot()
    const { signal } = options

    signal?.throwIfAborted()

    const result = await state.read(sourceId, versionId, 0, options.refresh)

    signal?.throwIfAborted()
    options.onMetadata?.(result)

    if (result.version.blockCount > 0 || !result.version.fileName) {
      if (options.all) {
        const pages: ExperienceSourceReadResult[] = [result]

        const offsets = Array.from(
          { length: Math.ceil(result.version.blockCount / 20) - 1 },
          (_, index) => (index + 1) * 20,
        )

        for (let index = 0; index < offsets.length; index += 3) {
          signal?.throwIfAborted()

          pages.push(
            ...(await Promise.all(
              offsets
                .slice(index, index + 3)
                .map((pageOffset) =>
                  state.read(sourceId, result.version.id, pageOffset),
                ),
            )),
          )
        }

        signal?.throwIfAborted()

        return {
          ...result,
          blocks: pages.flatMap((page) => page.blocks),
          hasMore: false,
        }
      }

      if (offset || blockIds) {
        if (!offset && blockIds) {
          const blocks = result.blocks.filter((block) =>
            blockIds.includes(block.id),
          )

          if (blocks.length === blockIds.length && blocks.length <= limit)
            return { ...result, blocks, hasMore: false }
        }

        const page = await state.read(
          sourceId,
          result.version.id,
          offset,
          options.refresh,
          blockIds,
          limit,
        )

        signal?.throwIfAborted()

        return page
      }

      return {
        ...result,
        blocks: result.blocks.slice(0, limit),
        hasMore: result.hasMore || result.blocks.length > limit,
      }
    }

    const blob = await state.original(sourceId, result.version.id)

    signal?.throwIfAborted()

    const content = await loadFileContent(blob, result.version.fileName)

    signal?.throwIfAborted()

    const blocks = blockIds
      ? content.blocks.filter((block) => blockIds.includes(block.id))
      : options.all
        ? content.blocks
        : content.blocks.slice(offset, offset + limit)

    if (blockIds?.some((id) => !blocks.some((block) => block.id === id)))
      throw new Error('引用的原文段落不存在。')

    return {
      ...result,
      version: {
        ...result.version,
        textLength: content.text.length,
        blockCount: content.blocks.length,
      },
      blocks,
      hasMore:
        !options.all &&
        !blockIds &&
        offset + blocks.length < content.blocks.length,
      warning: content.warning,
    }
  }

  function loadFileContent(blob: Blob, fileName: string) {
    const cached = contents.get(blob)

    if (cached) return cached

    // 同一版本的原件共享解析，退出其中一个读者不会取消其他读者。
    const request = parse(blob, fileName).catch((error: unknown) => {
      contents.delete(blob)

      throw error
    })

    contents.set(blob, request)

    return request
  }

  return readExperienceContent
}
