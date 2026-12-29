import type {
  ExtractedExperienceFile,
  ExperienceSaveResult,
} from '../contracts/types'
import type { SaveOptions, UploadCommand } from '../contracts/upload'

interface UploadPorts {
  ownerId: () => string | null
  generation: () => number
  subscribe: (listener: (state: { generation: number }) => void) => () => void
  prepareFile: (file: File) => ExtractedExperienceFile
  loadTextExtractor: () => Promise<
    (input: string, name: string) => ExtractedExperienceFile
  >
  save: (options: SaveOptions) => Promise<ExperienceSaveResult>
}

export function createExperienceUpload(ports: UploadPorts) {
  return async function persistExperienceUpload(
    options: UploadCommand & {
      extracted?: ExtractedExperienceFile
      controller: AbortController
      onExtracted: (value: ExtractedExperienceFile) => void
      onSaving?: () => void
    },
  ) {
    const {
      controller,
      onExtracted,
      onSaving,
      extracted: cached,
      text,
      ...command
    } = options

    const generation = ports.generation()
    const ownerId = ports.ownerId()

    if (!ownerId) throw new Error('请先登录后使用职业档案。')

    const signal = controller.signal

    const unsubscribe = ports.subscribe((state) => {
      if (state.generation !== generation) controller.abort()
    })

    try {
      let extracted = cached

      if (!extracted) {
        signal.throwIfAborted()

        if (text === undefined) extracted = ports.prepareFile(options.file)
        else {
          const extractExperienceText = await ports.loadTextExtractor()

          signal.throwIfAborted()
          extracted = extractExperienceText(text, options.name)
        }

        onExtracted(extracted)
      }

      signal.throwIfAborted()
      onSaving?.()

      return await ports.save({ ...command, ownerId, extracted, signal })
    } finally {
      unsubscribe()
    }
  }
}
