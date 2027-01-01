import type { CatalogQuery } from '../types'
import { z } from 'zod'
import { templateIdSchema } from '@/modules/template/contracts/identity'
import {
  assetRefSchema,
  catalogFacetsSchema,
  catalogQuerySchema,
  exampleRefSchema,
} from './catalog-schema'
import { publicTemplateTransport as transport } from '../transport/transport'
import { CATALOG_PAGE_SIZE } from '../types'

const cardRows = z
  .array(
    z.object({
      template_id: templateIdSchema,
      current_version: z.number().int().positive(),
      name: z.string().min(1).max(100),
      description: z.string().max(500),
      style: z.string().min(1).max(60),
      layout: z.string().min(1).max(60),
      default_example: exampleRefSchema,
      default_asset: assetRefSchema,
      card_asset: assetRefSchema.nullable(),
    }),
  )
  .max(CATALOG_PAGE_SIZE + 1)

export const galleryCatalogSource = {
  async listTemplatePage(query: CatalogQuery = {}) {
    const { offset, style, layout } = catalogQuerySchema.parse(query)

    const rows = cardRows.parse(
      await transport('official_template_card_summaries', {
        select:
          'template_id,current_version,name,description,style,layout,default_example,default_asset,card_asset',
        order: 'sort_order.asc,template_id.asc',
        offset: String(offset),
        limit: String(CATALOG_PAGE_SIZE + 1),
        ...(style && { style: `eq.${style}` }),
        ...(layout && { layout: `eq.${layout}` }),
      }),
    )

    return {
      items: rows.slice(0, CATALOG_PAGE_SIZE).map((row) => ({
        templateId: row.template_id,
        currentVersion: row.current_version,
        name: row.name,
        description: row.description,
        category: { style: row.style, layout: row.layout },
        defaultExample: row.default_example,
        defaultPreview: { asset: row.default_asset },
        ...(row.card_asset && { cardPreview: { asset: row.card_asset } }),
      })),
      nextOffset:
        rows.length > CATALOG_PAGE_SIZE ? offset + CATALOG_PAGE_SIZE : null,
    }
  },
  async getCatalogFacets() {
    return catalogFacetsSchema.parse(
      await transport('rpc/official_resume_template_facets'),
    )
  },
}
