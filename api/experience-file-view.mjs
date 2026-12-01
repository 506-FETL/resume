import { handleExperienceFileView } from '../server/experience-file-view/handler.mjs'

export default function experienceFileView(request, response) {
  return handleExperienceFileView(request, response, process.env)
}
