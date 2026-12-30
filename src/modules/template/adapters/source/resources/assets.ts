import type { TemplateAssetRef } from '../types'
import { z } from 'zod'
import { TemplateResolutionError } from '@/modules/template/domain/errors'

const assetEnvelopeSchema = z.object({
  content_hash: z.string(),
  mime_type: z.string(),
  content_base64: z.string().min(4).max(699052),
})

export function decodeAsset(input: unknown, ref: TemplateAssetRef) {
  const asset = assetEnvelopeSchema.parse(input)

  if (asset.content_hash !== ref.hash || asset.mime_type !== ref.mimeType)
    throw new TemplateResolutionError(
      'REFERENCE_MISMATCH',
      '模板素材与请求的引用不一致',
    )

  const bytes = Uint8Array.from(atob(asset.content_base64), (char) =>
    char.charCodeAt(0),
  )

  if (bytes.byteLength !== ref.byteLength)
    throw new TemplateResolutionError(
      'INVALID_DEFINITION',
      '模板素材不完整，请重试',
    )

  return new Blob([bytes], { type: ref.mimeType })
}
