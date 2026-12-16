import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { TemplateDefinition } from '@/lib/resume-template/declarative/types'
import { createTemplateRenderer } from '@/components/resume/runtime/declarative-renderer/renderer'
import { createTemplateStyleEnvironment } from '@/lib/resume-template/declarative/styles'

export function mountHeading(
  target: HTMLElement,
  definition: TemplateDefinition,
) {
  const render = createTemplateRenderer({
    definition,
    content: { profile: null, sections: [] },
    environment: createTemplateStyleEnvironment(
      definition,
      definition.appearanceDefaults,
    ),
  })

  const heading = render(
    [{ id: 'title', type: 'text', binding: 'section.title' }],
    { section: { key: 'self_evaluation', title: '自我评价', blocks: [] } },
  )

  flushSync(() => createRoot(target).render(heading))
}
