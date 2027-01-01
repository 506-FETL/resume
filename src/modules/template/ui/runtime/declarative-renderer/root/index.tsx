import type { TemplateResumeData } from '../../context/resume-data-context'
import type { ResumeAppearanceConfig } from '@/modules/resume/contracts/schema/config/appearance'
import { useResumeContext } from '../../context/resume-context'
import type { DeclarativeRendererProps } from '../types'
import { use } from 'react'
import { TemplateRegionContext } from '../../template-region-context'
import { createTemplateRenderer } from '../renderer'
import { TemplateResolutionError } from '@/modules/template/domain/errors'
import { routeTemplateSections } from '@/modules/template/domain/declarative/page'

export interface RuntimeProps {
  definition: DeclarativeRendererProps['definition']
  data: TemplateResumeData
  appearance: ResumeAppearanceConfig
  projectionReferenceDate: string
}

function renderRegions(props: DeclarativeRendererProps) {
  const { definition, content } = props
  const renderNodes = createTemplateRenderer(props)

  return definition.page.regions.map((region) => (
    <div
      key={region.id}
      data-template-region={region.id}
      style={{ minWidth: 0 }}
    >
      {renderNodes(region.document ?? definition.document, {
        profile: content.profile,
        sections: routeTemplateSections(definition, content.sections, region),
        region,
      })}
    </div>
  ))
}

// 同一正文投影只展开一次，跨区域累计预算与主评论投影，测量和每页复用对应区域。
const rendered = new WeakMap<
  DeclarativeRendererProps['content'],
  Pick<RuntimeProps, 'definition' | 'appearance'> & {
    regions: ReturnType<typeof renderRegions>
  }
>()

export function DeclarativeRenderer({ definition, appearance }: RuntimeProps) {
  const regionId = use(TemplateRegionContext)
  const { environment, content } = useResumeContext()
  let cached = rendered.get(content)

  if (
    !cached ||
    cached.definition !== definition ||
    cached.appearance !== appearance
  ) {
    const regions = renderRegions({
      definition,
      content,
      environment,
    })

    cached = { definition, appearance, regions }
    rendered.set(content, cached)
  }

  if (regionId === null) return cached.regions

  const region = cached.regions.find(({ key }) => key === regionId)

  if (!region)
    throw new TemplateResolutionError(
      'INVALID_DEFINITION',
      '请求的模板区域不存在',
    )

  return region
}
