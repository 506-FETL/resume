import { templateCreationDefaults } from '@/modules/template/application/runtime/default-selection'
import { resumeTemplateSource } from '@/modules/template/public/catalog'

export {
  getDefaultTemplateSelection,
  resolveDefaultTemplateBinding,
} from '@/modules/template/adapters/source/default-selection'

export const getTemplateCreationDefaults = templateCreationDefaults.bind(
  null,
  resumeTemplateSource,
)
