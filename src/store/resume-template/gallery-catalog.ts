import type { TemplateCardSummary } from '@/modules/template/adapters/source/types'
import type { CatalogState } from './catalog'
import { create } from 'zustand'
import { galleryCatalogSource } from '@/modules/template/adapters/source/catalog/gallery'
import { createCatalogActions } from './catalog'

export const useTemplateGalleryCatalog = create<
  CatalogState<TemplateCardSummary>
>((set, get) => createCatalogActions(galleryCatalogSource, set, get))
