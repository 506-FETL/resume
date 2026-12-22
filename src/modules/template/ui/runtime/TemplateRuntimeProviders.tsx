import type { PropsWithChildren } from 'react'
import type { TemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { ResumeAppearanceConfig } from '@/modules/resume/contracts/snapshot'
import { use, useMemo } from 'react'
import { ResumeThumbnailContext } from './thumbnail-context'
import { ResumeContext } from '@/modules/template/ui/runtime/context/resume-context'
import { TemplateResumeDataProvider } from '@/modules/template/ui/runtime/context/resume-data-context'
import { getTemplateProjection } from './template-projection'
import { resolveResumeAppearanceStyles } from '@/modules/template/application/runtime/resolve-appearance'
import { normalizeResumeAppearance } from '@/modules/resume/contracts/snapshot'

export function TemplateRuntimeProviders({
  children,
  data,
  appearance,
  projectionReferenceDate,
  tokens,
}: PropsWithChildren<{
  data: TemplateResumeData
  appearance: Partial<ResumeAppearanceConfig>
  projectionReferenceDate: string
  tokens?: TemplateDefinition['tokens']
}>) {
  const thumbnail = use(ResumeThumbnailContext)

  const { font, spacing, theme } = useMemo(() => {
    const normalized = normalizeResumeAppearance(appearance)
    const styles = resolveResumeAppearanceStyles(normalized)

    if (!tokens) return styles

    const primaryColor =
      normalized.theme.theme === 'default'
        ? tokens.primary
        : styles.theme.primaryColor

    return {
      ...styles,
      theme: {
        ...styles.theme,
        primaryColor,
        progressBarFill: primaryColor,
        accentColor: tokens.accent,
      },
    }
  }, [appearance, tokens])

  const commentNodesByKey = useMemo(
    () => getTemplateProjection(data, projectionReferenceDate).nodes,
    [data, projectionReferenceDate],
  )

  const resumeContext = useMemo(
    () => ({
      theme,
      spacing,
      font,
      projectionReferenceDate,
      commentNodesByKey,
    }),
    [commentNodesByKey, font, projectionReferenceDate, spacing, theme],
  )

  return (
    <TemplateResumeDataProvider value={data}>
      <ResumeContext value={resumeContext}>
        <div
          data-resume-runtime-root
          data-resume-runtime-ready='true'
          style={{
            fontFamily: thumbnail ? 'system-ui' : font.fontFamily,
            fontSynthesis: 'none',
            fontSize: font.contentSize,
            fontWeight: font.normalWeight,
            lineHeight: spacing.lineHeight,
            color: theme.textPrimary,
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
