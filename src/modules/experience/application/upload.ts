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
    options: UploadCommand & { signal?: AbortSignal },
  ) {
    if (!ports.ownerId()) throw new Error('请先登录后使用职业档案。')

    const { signal, text, ...command } = options

    signal?.throwIfAborted()

    const extracted =
      text === undefined
        ? ports.prepareFile(options.file)
        : (await ports.loadTextExtractor())(text, options.name)

    signal?.throwIfAborted()

    return ports.save({ ...command, extracted })
  }
}
