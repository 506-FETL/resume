import { ErrorBoundary } from 'react-error-boundary'
import TemplateResourceStatus from '@/modules/template/ui/template-resource-status'
import { asTemplateError } from '@/modules/template/domain/errors'
import { DeclarativeRenderer, type RuntimeProps } from './declarative-renderer'
import { TemplateRuntimeProviders } from './TemplateRuntimeProviders'
import '@fontsource-variable/noto-sans-sc/wght.css'
import '@/styles/resume-fonts.css'

export function ResumeTemplateRuntime(props: RuntimeProps) {
  return (
    <ErrorBoundary
      resetKeys={[props.definition, props.data, props.appearance]}
      fallbackRender={({ error, resetErrorBoundary }) => (
        <div
          data-resume-runtime-ready='false'
          data-resume-runtime-error={asTemplateError(error).message}
        >
          <TemplateResourceStatus
            error={asTemplateError(error).message}
            onRetry={resetErrorBoundary}
          />
        </div>
      )}
    >
      <TemplateRuntimeProviders {...props}>
        <DeclarativeRenderer {...props} />
      </TemplateRuntimeProviders>
    </ErrorBoundary>
  )
}
