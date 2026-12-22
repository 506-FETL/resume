import type {
  AdaptedResumeContent,
  CommentNodes,
} from '../../contracts/content'
import type { TemplateResumeData } from '@/modules/template/contracts/resume-data'
import { adaptProfile } from './adapt-profile'
import { adaptSections } from './adapt-sections'

export function adaptResumeContent(
  data: TemplateResumeData,
  nodes: CommentNodes,
): AdaptedResumeContent {
  return {
    profile: adaptProfile(data, nodes),
    sections: adaptSections(data, nodes),
  }
}
