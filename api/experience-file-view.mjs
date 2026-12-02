import buildConfig from '../build/experience-file-view-config.json' with { type: 'json' }
import { handleExperienceFileView } from '../server/experience-file-view/handler.mjs'

const config = Object.fromEntries(
  Object.entries(buildConfig).map(([name, value]) => [
    name,
    process.env[name] ?? value,
  ]),
)

export default function experienceFileView(request, response) {
  return handleExperienceFileView(request, response, config)
}
