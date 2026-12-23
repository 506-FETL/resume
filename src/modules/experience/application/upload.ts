import type {
  ExtractedExperienceFile,
  ExperienceSaveResult,
} from '../contracts/types'
import type { SaveOptions } from '../contracts/upload'

interface UploadPorts {
  generation: () => number
  subscribe: (listener: (state: { generation: number }) => void) => () => void
  prepareFile: (file: File) => ExtractedExperienceFile
  loadTextExtractor: () => Promise<
    (input: string, name: string) => ExtractedExperienceFile
  >
  save: (options: SaveOptions) => Promise<ExperienceSaveResult>
}

export function createExperienceUpload(ports: UploadPorts) {
  return async function persistExperienceUpload(options: {
    operationId: string
    firstAttempt?: boolean
    sourceId?: string
    conversationId?: string
    name: string
    expectedName?: string
    file?: File
    text?: string
    extracted?: ExtractedExperienceFile
    controller: AbortController
    onExtracted: (value: ExtractedExperienceFile) => void
    onSaving: () => void
  }) {
    const generation = ports.generation()
    const signal = options.controller.signal

    const unsubscribe = ports.subscribe((state) => {
      if (state.generation !== generation) options.controller.abort()
    })

    try {
      let extracted = options.extracted

      if (!extracted) {
        signal.throwIfAborted()

        if (options.file) extracted = ports.prepareFile(options.file)
        else {
          const extractExperienceText = await ports.loadTextExtractor()

          signal.throwIfAborted()
          extracted = extractExperienceText(options.text ?? '', options.name)
        }

        options.onExtracted(extracted)
      }

      signal.throwIfAborted()
      options.onSaving()

      return await ports.save({
        operationId: options.operationId,
        firstAttempt: options.firstAttempt,
        sourceId: options.sourceId,
        conversationId: options.conversationId,
        name: options.name,
        expectedName: options.expectedName,
        extracted,
        file: options.file,
        signal,
      })
    } finally {
      unsubscribe()
    }
  }
}
