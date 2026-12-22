import { createHash } from 'node:crypto'
import type { Page } from '@playwright/test'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { TemplateCatalogItem } from '@/modules/template/adapters/source/types'

// 创建向导验证远端模板和缩略图的精确引用。测试使用能展示姓名、经历和自评的合成模板。
export const definition: TemplateDefinition = {
  schemaVersion: 3,
  templateId: 'default',
  version: 3,
  renderContract: 'declarative-page@1',
  page: {
    fullBleed: false,
    gap: 0,
    regions: [{ id: 'main', width: 100, sections: 'remaining' }],
  },
  capabilities: [],
  document: [
    { id: 'name', type: 'field', binding: 'profile.name' },
    { id: 'sections', type: 'sections' },
  ],
  section: [{ id: 'blocks', type: 'blocks' }],
  contentByKind: {
    experience: [
      {
        id: 'entries',
        type: 'repeat',
        source: 'block.items',
        layout: 'stack',
        children: [
          { id: 'title', type: 'field', binding: 'item.title' },
          { id: 'detail', type: 'richText', binding: 'item.description' },
        ],
      },
    ],
    skills: [],
    fieldList: [],
    tagList: [],
    richText: [{ id: 'content', type: 'richText', binding: 'block.richText' }],
  },
  styles: {},
  tokens: { primary: '#111827', accent: '#374151' },
  assets: [],
  appearanceDefaults: {
    theme: { theme: 'default' },
    font: { fontFamily: 'noto-sans-sc', fontSize: 14 },
    spacing: { sectionSpacing: 20, lineHeight: 1.6, pageMargin: 16 },
  },
}

const content = JSON.stringify(definition)
const content_hash = createHash('sha256').update(content).digest('hex')

const preview = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

const hash = createHash('sha256').update(preview).digest('hex')
const example = { exampleId: 'graduate', version: 1 }

export const metadata: TemplateCatalogItem = {
  schemaVersion: 3,
  renderContract: definition.renderContract,
  templateId: definition.templateId,
  currentVersion: definition.version,
  name: '验收模板',
  description: '示例',
  category: { style: '简约', layout: '单栏' },
  defaultExample: example,
  examples: [{ ...example, name: '应届生', description: '' }],
  previews: [
    {
      templateId: definition.templateId,
      templateVersion: definition.version,
      example,
      appearance: definition.appearanceDefaults,
      projectionReferenceDate: '2026-12-01',
      asset: {
        mimeType: 'image/png',
        width: 1,
        height: 1,
        hash,
        byteLength: preview.length,
      },
    },
  ],
}

export async function serveTemplate(page: Page, origin = 'https://p0.invalid') {
  await page.route(
    `${origin}/rest/v1/official_resume_template_catalog?*`,
    (route) =>
      route.fulfill({
        json: [{ metadata, listed: true, name: metadata.name }],
      }),
  )

  await page.route(
    `${origin}/rest/v1/official_resume_template_versions?*`,
    (route) => route.fulfill({ json: [{ content, content_hash }] }),
  )

  await page.route(
    `${origin}/storage/v1/object/public/resume-template-previews/${hash}`,
    (route) => route.fulfill({ contentType: 'image/png', body: preview }),
  )
}
