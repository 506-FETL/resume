import type { TemplateCardSummary } from '@/modules/template/contracts/source'
import type { CatalogState } from './catalog'
import { create } from 'zustand'
import { galleryCatalogSource } from '@/composition/template/gallery'
import { createCatalogActions } from './catalog'

export const useTemplateGalleryCatalog = create<
  CatalogState<TemplateCardSummary>
>((set, get) => createCatalogActions(galleryCatalogSource, set, get))
