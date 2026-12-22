import type { TemplateAssetRef } from '@/modules/template/contracts/source'
import type { TemplateResolutionError } from '../domain/errors'

export type TemplateImage =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'error'; error: TemplateResolutionError }

export interface ImageResources {
  images: Record<string, TemplateImage>
  load: (asset: TemplateAssetRef, force?: boolean) => Promise<void>
  retain: (hash: string, graceMs?: number) => () => void
}
