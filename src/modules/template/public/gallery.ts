import type { TemplateAssetRef } from '@/modules/template/adapters/source/types'
import { templatePreviewUrl } from '@/modules/template/adapters/source/catalog/preview-url'

export const getTemplatePreviewUrl = (asset: TemplateAssetRef) =>
  templatePreviewUrl(import.meta.env.VITE_SUPABASE_URL, asset)

export { galleryCatalogSource } from '@/modules/template/adapters/source/catalog/gallery'
