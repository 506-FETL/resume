import { bindVariantTree } from '@/modules/optimization/application/variant/lineage'
import { readCloudResumeTree } from '@/composition/resume/drafts/cloud-lineage'

export const fetchVariantTree = bindVariantTree(readCloudResumeTree)
