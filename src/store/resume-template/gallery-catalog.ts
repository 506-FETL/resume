import type { TemplateCardSummary } from '@/modules/template/contracts/source'
import type { CatalogState } from './catalog'
import { create } from 'zustand'
import { galleryCatalogSource } from '@/modules/template/adapters/source/gallery'
import { createCatalogActions } from './catalog'

export const useTemplateGalleryCatalog = create<
  CatalogState<TemplateCardSummary>
>((set, get) => createCatalogActions(galleryCatalogSource, set, get))
