import type { TemplateTransport } from './transport'
import type { TemplateSource } from '../types'
import { z } from 'zod'
import {
  templateIdSchema,
  templateRefSchema,
} from '@/modules/template/contracts/identity'
import { TemplateResolutionError } from '@/modules/template/domain/errors'
import { readPublishedDefinition } from '@/modules/template/domain/definition-schema'
import { catalogQuerySchema, exampleRefSchema } from '../catalog/catalog-schema'
import { CATALOG_PAGE_SIZE } from '../types'

export function createRemoteTemplateSource(
  transport: TemplateTransport,
): TemplateSource {
  async function version(
    path: string,
    params: Record<string, string>,
  ): Promise<unknown> {
    const [row] = z
      .array(z.object({ content: z.string().max(524288) }))
      .max(1)
      .parse(
        await transport(path, { select: 'content', ...params, limit: '1' }),
      )

    if (!row)
      throw new TemplateResolutionError(
        'VERSION_NOT_FOUND',
        '未找到已发布的指定资源版本，请联系维护者',
      )

    return JSON.parse(row.content)
  }

  return {
    async listTemplatePage(query = {}) {
      const { offset, style, layout } = catalogQuerySchema.parse(query)

      const [response, { catalogItemSchema }] = await Promise.all([
        transport('official_resume_template_catalog', {
          select: 'metadata',
          listed: 'eq.true',
          order: 'sort_order.asc,template_id.asc',
          offset: String(offset),
          limit: String(CATALOG_PAGE_SIZE + 1),
          ...(style && { style: 'eq.' + style }),
          ...(layout && { layout: 'eq.' + layout }),
        }),
        import('../resources/resource-schema'),
      ])

      const rows = z
        .array(z.object({ metadata: catalogItemSchema }))
        .max(CATALOG_PAGE_SIZE + 1)
        .parse(response)

      return {
        items: rows.slice(0, CATALOG_PAGE_SIZE).map((row) => row.metadata),
        nextOffset:
          rows.length > CATALOG_PAGE_SIZE ? offset + CATALOG_PAGE_SIZE : null,
      }
    },
    async getTemplateCatalogEntry(templateId) {
      const id = templateIdSchema.parse(templateId)

      // 已下架的模板仍可按简历绑定读取。
      const [response, { catalogItemSchema }] = await Promise.all([
        transport('official_resume_template_catalog', {
          select: 'metadata,listed',
          template_id: 'eq.' + id,
          limit: '1',
        }),
        import('../resources/resource-schema'),
      ])

      const [row] = z
        .array(z.object({ metadata: catalogItemSchema, listed: z.boolean() }))
        .max(1)
        .parse(response)

      if (!row) return null
      if (row.metadata.templateId !== id)
        throw new TemplateResolutionError(
          'REFERENCE_MISMATCH',
          '目录模板与请求不一致',
        )

      return { item: row.metadata, listed: row.listed }
    },
    async getTemplateName(templateId) {
      const [row] = z
        .array(z.object({ name: z.string().min(1).max(100) }))
        .max(1)
        .parse(
          await transport('official_resume_template_catalog', {
            select: 'name:metadata->>name',
            template_id: 'eq.' + templateIdSchema.parse(templateId),
            limit: '1',
          }),
        )

      return row?.name ?? null
    },
    async getTemplateVersion(ref) {
      const parsed = templateRefSchema.parse(ref)

      const definition = await version('official_resume_template_versions', {
        template_id: 'eq.' + parsed.templateId,
        version: 'eq.' + parsed.templateVersion,
      })

      return readPublishedDefinition(definition, parsed)
    },
    async getExample(ref) {
      const { exampleId, version: number } = exampleRefSchema.parse({
        exampleId: ref.exampleId,
        version: ref.version,
      })

      const [response, { exampleSchema }] = await Promise.all([
        version('official_resume_example_versions', {
          example_id: 'eq.' + exampleId,
          version: 'eq.' + number,
        }),
        import('../resources/resource-schema'),
      ])

      const example = exampleSchema.parse(response)

      if (example.exampleId !== exampleId || example.version !== number)
        throw new TemplateResolutionError(
          'REFERENCE_MISMATCH',
          '示例版本与请求不一致',
        )

      return example
    },
  }
}
