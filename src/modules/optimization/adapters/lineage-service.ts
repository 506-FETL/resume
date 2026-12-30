import { readResumeTree } from '@/modules/resume/adapters/lineage'
import { bindVariantTree } from '@/modules/optimization/application/variant/lineage'

export const fetchVariantTree = bindVariantTree(readResumeTree)
