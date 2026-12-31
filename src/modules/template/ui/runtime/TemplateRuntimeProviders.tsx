import type { PropsWithChildren } from 'react'
import type { RuntimeProps } from './declarative-renderer'
import { use, useMemo } from 'react'
import { ResumeThumbnailContext } from './thumbnail-context'
import { ResumeContext } from './context/resume-context'
import { TemplateResumeDataProvider } from './context/resume-data-context'
import { getTemplateProjection } from './template-projection'
import { createTemplateStyleEnvironment } from '@/modules/template/domain/declarative/styles/styles'

export function TemplateRuntimeProviders({
  children,
  data,
  appearance,
  projectionReferenceDate,
  definition,
}: PropsWithChildren<RuntimeProps>) {
  const thumbnail = use(ResumeThumbnailContext)

  const context = useMemo(
    () => ({
      environment: createTemplateStyleEnvironment(definition, appearance),
      ...getTemplateProjection(data, projectionReferenceDate),
    }),
    [data, projectionReferenceDate, appearance, definition],
  )

  const { fontFamily, numbers, colors } = context.environment

  return (
    <TemplateResumeDataProvider value={data}>
      <ResumeContext value={context}>
        <div
          data-resume-runtime-root
          data-resume-runtime-ready='true'
          style={{
            fontFamily: thumbnail ? 'system-ui' : fontFamily,
            fontSynthesis: 'none',
            fontSize: numbers.contentSize,
            fontWeight: numbers.normalWeight,
            lineHeight: numbers.lineHeight,
            color: colors.text,
            overflowWrap: 'anywhere',
            boxSizing: 'border-box',
            printColorAdjust: 'exact',
            WebkitPrintColorAdjust: 'exact',
          }}
        >
          {children}
        </div>
      </ResumeContext>
    </TemplateResumeDataProvider>
  )
}
