import { ensureCloudResumeTemplateBinding as ensure } from '@/modules/resume/adapters/supabase/template-binding'
import {
  readSavedResumePreview as readPreview,
  readSavedResumeSource as readSource,
} from '@/modules/resume/adapters/supabase/saved-content'
import { bindResumeContentReader } from '@/modules/resume/adapters/supabase/get-by-id'
import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export {
  readCloudResumeAppearance,
  readCloudResumeJobDescription,
  readCloudResumeMetadata,
  readCloudResumeRevision,
  readCloudResumeSection,
  readCloudResumeType,
  readCloudVariantMetadata,
} from '@/modules/resume/adapters/supabase/get-by-id'

export function bindCloudResumeReads(resolve: ResolveTemplateBinding) {
  const readContent = bindResumeContentReader(resolve)

  return {
    readCloudResume: (id: string) => readContent(id, '*'),
    readSavedResumePreview: readPreview.bind(
      null,
      bindResumeContentReader(resolve, 'read-only'),
    ),
    readSavedResumeSource: readSource.bind(null, readContent),
    ensureCloudResumeTemplateBinding: ensure.bind(null, resolve),
  }
}

export {
  ownsCloudResume,
  readCloudResumeOverview,
} from '@/modules/resume/adapters/supabase/scope-reads'
