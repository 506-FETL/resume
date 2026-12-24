import { registerTool } from '@/modules/assistant/application/agent/tool-registry'
import { currentTime, userProfile } from './session'
import { atsReports, variantTree, resumeVersions } from './cloud-resume'
import { templates } from './templates'

registerTool(currentTime)
registerTool(userProfile)
registerTool(atsReports)
registerTool(variantTree)
registerTool(templates)
registerTool(resumeVersions)
