import { bindVariantTree } from '@/modules/optimization/application/variant/lineage'
import { readOfflineResumeTree } from '@/composition/resume/drafts/local-lineage'

export const fetchOfflineVariantTree = bindVariantTree(readOfflineResumeTree)
