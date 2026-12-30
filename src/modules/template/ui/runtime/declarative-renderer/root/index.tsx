import type { TemplateResumeData } from '../../context/resume-data-context'
import type { ResumeAppearanceConfig } from '@/modules/resume/contracts/schema/config/appearance'
import { createTemplateStyleEnvironment } from '@/modules/template/domain/declarative/styles/styles'
import type { DeclarativeRendererProps } from '../types'
import { use } from 'react'
import { getTemplateProjection } from '../../template-projection'
import { TemplateRegionContext } from '../../template-region-context'
import { createTemplateRenderer } from '../renderer'
import { TemplateResolutionError } from '@/modules/template/domain/errors'
import { routeTemplateSections } from '@/modules/template/domain/declarative/page'

export interface RuntimeProps extends Pick<
  DeclarativeRendererProps,
  'definition' | 'assetUrls'
> {
  data: TemplateResumeData
  appearance: ResumeAppearanceConfig
  projectionReferenceDate: string
}

function renderRegions({
  definition,
  content,
  environment,
  assetUrls,
}: DeclarativeRendererProps) {
  const renderNodes = createTemplateRenderer({
    definition,
    content,
    environment,
    assetUrls,
  })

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
  Pick<RuntimeProps, 'definition' | 'appearance' | 'assetUrls'> & {
    regions: ReturnType<typeof renderRegions>
  }
>()

export function DeclarativeRenderer({
  data,
  projectionReferenceDate,
  definition,
  appearance,
  assetUrls,
}: RuntimeProps) {
  const regionId = use(TemplateRegionContext)
  const { content } = getTemplateProjection(data, projectionReferenceDate)
  let cached = rendered.get(content)

  if (
    !cached ||
    cached.definition !== definition ||
    cached.appearance !== appearance ||
    cached.assetUrls !== assetUrls
  ) {
    const environment = createTemplateStyleEnvironment(definition, appearance)

    const regions = renderRegions({
      definition,
      content,
      environment,
      assetUrls,
    })

    cached = { definition, appearance, assetUrls, regions }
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
