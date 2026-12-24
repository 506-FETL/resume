import { createBlankResume } from '@/modules/import/domain/parse'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import type {
  TemplateDefinition,
  TemplateNode,
  TemplateAsset,
} from '@/modules/template/contracts/definition'
import { buildTemplateResumeData } from '../context/resume-data-context'

export const referenceDate = '2026-01-01'

export const asset: TemplateAsset = {
  id: 'stamp',
  sha256: 'a'.repeat(64),
  width: 64,
  height: 32,
  bytes: 128,
  required: true,
  mimeType: 'image/png',
}

export const image: TemplateNode = {
  type: 'image',
  id: 'stampImage',
  asset: 'stamp',
  alt: '装饰图',
}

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
  capabilities: ['rich-text-styles', 'images'],
  document: [
    { id: 'name', type: 'field', binding: 'profile.name' },
    { id: 'sections', type: 'sections' },
  ],
  section: [{ id: 'blocks', type: 'blocks' }],
  contentByKind: {
    experience: [],
    fieldList: [],
    tagList: [],
    skills: [],
    richText: [
      {
        id: 'summary',
        type: 'richText',
        binding: 'block.richText',
        elementStyles: { p: 'body' },
      },
    ],
  },
  styles: { body: { color: '#115577' } },
  tokens: { primary: '#222222', accent: '#333333' },
  assets: [],
  appearanceDefaults: DEFAULT_RESUME_APPEARANCE,
}

export function sample() {
  const resume = createBlankResume()

  resume.basics.name = '测试姓名'
  resume.self_evaluation.content =
    '<p>第一段<br>换行</p><ul><li><p><strong>第二段</strong></p></li></ul>'

  return buildTemplateResumeData({
    ...resume,
    order: DEFAULT_ORDER,
    visibility: { ...DEFAULT_VISIBILITY, self_evaluation: false },
    type: 'default',
  })
}
