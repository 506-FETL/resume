import type {
  ExtractedExperienceFile,
  ExperienceSaveResult,
} from '../contracts/types'
import type { SaveOptions, UploadCommand } from '../contracts/upload'

interface UploadPorts {
  ownerId: () => string | null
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
      signal?: AbortSignal
      onExtracted: (value: ExtractedExperienceFile) => void
    },
  ) {
    const { signal, onExtracted, extracted: cached, text, ...command } = options

    const ownerId = ports.ownerId()

    if (!ownerId) throw new Error('请先登录后使用职业档案。')

    let extracted = cached

    if (!extracted) {
      signal?.throwIfAborted()

      if (text === undefined) extracted = ports.prepareFile(options.file)
      else {
        const extractExperienceText = await ports.loadTextExtractor()

        signal?.throwIfAborted()
        extracted = extractExperienceText(text, options.name)
      }

      onExtracted(extracted)
    }

    signal?.throwIfAborted()

    return ports.save({ ...command, ownerId, extracted, signal })
  }
}
