import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import type { TemplateDefinition } from '@/modules/template/contracts/definition'

export function template(): TemplateDefinition {
  return {
    schemaVersion: 3,
    templateId: 'minimal',
    version: 1,
    renderContract: 'declarative-page@1',
    capabilities: [],
    page: {
      fullBleed: false,
      gap: 0,
      regions: [{ id: 'main', sections: 'remaining', width: 1 }],
    },
    document: [{ id: 'sections', type: 'sections' }],
    section: [{ id: 'blocks', type: 'blocks' }],
    contentByKind: {
      experience: [],
      skills: [],
      richText: [],
      fieldList: [],
      tagList: [],
    },
    styles: {
      fixed: { height: 20 },
      rotate: { rotate: 2 },
      normal: { fontWeight: 400 },
    },
    tokens: { primary: '#223344', accent: '#445566' },
    assets: [],
    appearanceDefaults: DEFAULT_RESUME_APPEARANCE,
  }
}
