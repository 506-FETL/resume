import type {
  TemplateDefinition,
  TemplateNode,
  RenderScope,
} from '@/modules/template/domain/declarative/types'
import type { AdaptedResumeContent } from '@/modules/template/contracts/content'
import type { TemplateStyleEnvironment } from '@/modules/template/domain/declarative/styles/styles'
import type { completeProfileFields } from '@/modules/template/domain/declarative/binding/complete-profile-fields'
import type { CSSProperties, ReactNode } from 'react'

export interface DeclarativeRendererProps {
  definition: TemplateDefinition
  content: AdaptedResumeContent
  environment: TemplateStyleEnvironment
  assetUrls?: ReadonlyMap<string, string>
}

export interface TemplateRenderContext {
  definition: TemplateDefinition
  environment: TemplateStyleEnvironment
  assetUrls?: ReadonlyMap<string, string>
  additionalProfileFields: ReturnType<typeof completeProfileFields>
  chargeNodes: (count: number) => void
  claimProjection: (key: string, projection?: string) => void
}

export interface NodePresentation {
  style: CSSProperties
  paint: ReactNode
  common: {
    'data-pagination-keep-with-next': boolean | undefined
    id: string | undefined
    'data-section': string | undefined
    'data-layout-node': string
    'data-pagination-atomic': boolean | undefined
  }
}

export type RenderNodes = (
  nodes: TemplateNode[],
  scope: RenderScope,
) => ReactNode[]
