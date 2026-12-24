import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { templates } from './templates.ts'

export function hashBytes(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex')
}

export const releases = templates.map((definition) => {
  const basic = definition.templateId === 'default'
  const example = { exampleId: basic ? 'graduate' : 'frontend', version: 1 }

  const bytes = readFileSync(
    new URL(example.exampleId + '.png', import.meta.url),
  )

  const asset = {
    mimeType: 'image/png',
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    byteLength: bytes.length,
    hash: hashBytes(bytes),
  }

  const {
    schemaVersion,
    renderContract,
    templateId,
    version: templateVersion,
    appearanceDefaults: appearance,
  } = definition

  const metadata = {
    schemaVersion,
    renderContract,
    templateId,
    currentVersion: templateVersion,
    name: basic ? '简约单栏' : '青色标题',
    description: basic
      ? '细线分隔栏目，日期靠右对齐。'
      : '色带标出栏目，便于查阅工作和项目经历。',
    category: { style: basic ? '简约' : '商务', layout: '单栏' },
    defaultExample: example,
    examples: [
      { ...example, name: basic ? '应届求职' : '前端开发', description: '' },
    ],
    previews: [
      {
        templateId,
        templateVersion,
        example,
        appearance,
        projectionReferenceDate: '2026-10-21',
        asset,
      },
    ],
  }

  return { definition, metadata, bytes, asset }
})
