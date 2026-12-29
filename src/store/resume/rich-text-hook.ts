import type { FormDataMap } from '@/modules/resume/contracts/fields'

export type RichTextExternalWriteHook = <K extends keyof FormDataMap>(
  resumeId: string | null,
  sectionKey: K,
  prevSection: FormDataMap[K],
  nextSection: FormDataMap[K],
) => void

let richTextExternalWriteHook: RichTextExternalWriteHook | null = null

export function registerRichTextExternalWriteHook(
  hook: RichTextExternalWriteHook,
): () => void {
  richTextExternalWriteHook = hook

  return () => {
    if (richTextExternalWriteHook === hook) {
      richTextExternalWriteHook = null
    }
  }
}

export function notifyRichTextExternalWrite<K extends keyof FormDataMap>(
  resumeId: string | null,
  sectionKey: K,
  prevSection: FormDataMap[K],
  nextSection: FormDataMap[K],
): void {
  richTextExternalWriteHook?.(resumeId, sectionKey, prevSection, nextSection)
}
