import { expect, it } from 'vitest'
import { readPublishedDefinition } from '@/modules/template/domain/definition-schema'
import { catalogItemSchema } from '@/modules/template/adapters/source/resources/resource-schema'
import { exampleSchema } from '@/modules/template/adapters/source/resources/example-schema'
import { releases } from '../../../scripts/self-host/releases.ts'
import { readFileSync } from 'node:fs'

it('随库发布的两个目录、定义和示例全部使用真实解析器核对', () => {
  const sql = readFileSync(
    'supabase/migrations/20261022123805_official_resume_template_resources.sql',
    'utf8',
  )

  expect(releases.map((item) => item.definition.templateId)).toEqual([
    'default',
    'classic-ribbon',
  ])

  for (const { definition, metadata } of releases) {
    expect(
      readPublishedDefinition(definition, {
        templateId: metadata.templateId,
        templateVersion: metadata.currentVersion,
      }),
    ).toMatchObject({
      schemaVersion: 3,
      templateId: metadata.templateId,
      version: metadata.currentVersion,
    })

    const item = catalogItemSchema.parse({
      ...metadata,
      newField: true,
      category: { ...metadata.category, newField: true },
    })

    const example = item.defaultExample
    const prefix = `values ('${example.exampleId}', ${example.version}, '`
    const raw = sql.split(prefix)[1].split("', '")[0]
    const sample = JSON.parse(raw.replaceAll("''", "'"))

    const data = exampleSchema.parse({
      ...sample,
      newField: true,
      content: { ...sample.content, newField: true },
    })

    expect(item).toEqual(metadata)
    expect(data.content).not.toHaveProperty('newField')

    expect(item.previews[0]).toMatchObject({
      example,
      appearance: definition.appearanceDefaults,
      projectionReferenceDate: data.projectionReferenceDate,
    })
  }
})
