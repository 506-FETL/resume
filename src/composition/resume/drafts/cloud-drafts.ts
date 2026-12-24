import { readCloudVariantParent as readParent } from '@/modules/resume/adapters/supabase/variant-parent'
import { bindResumeContentReader } from '@/modules/resume/adapters/supabase/get-by-id'
import type { ResolveTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export {
  cloneResumeAsDraft,
  applyVariantChanges,
  markVariantFailed,
  deleteDraftVariant,
} from '@/modules/resume/adapters/supabase/variants'

export function readCloudVariantParent(
  resolveBinding: ResolveTemplateBinding,
  id: string,
) {
  return readParent(bindResumeContentReader(resolveBinding), id)
}
