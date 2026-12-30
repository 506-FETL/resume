import { useTemplateName } from '@/modules/template/store/use-template-name'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { RotateCw } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import AnimatedContent from '@/components/motion/animated-content'
import { Skeleton } from '@/components/ui/skeleton'
import { DURATION } from '@/lib/motion'

export default function TemplateBadge({
  binding,
}: {
  binding?: ResumeTemplateBinding | null
}) {
  const reduceMotion = useReducedMotion()
  const templateId = binding?.templateId

  const {
    ref: badgeRef,
    name,
    loading,
    error,
    refetch,
  } = useTemplateName(templateId)

  const label = !templateId ? '未设置模板' : (name ?? templateId)

  const title = binding
    ? `当前模板：${name ?? templateId} · v${binding.templateVersion}`
    : '简历尚未绑定有效模板'

  return (
    <div ref={badgeRef} className='min-w-0'>
      <AnimatedContent
        animationKey={`${templateId}:${loading ? 'loading' : label}`}
        className='min-h-5 min-w-0'
      >
        <div
          className='flex min-w-0 items-center gap-1'
          data-resume-template-tag={templateId ?? ''}
        >
          {loading ? (
            <Skeleton
              className='h-3.5 w-14 max-w-full'
              aria-label='正在加载模板名称'
            />
          ) : (
            <span className='truncate' title={title} aria-label={title}>
              {label}
            </span>
          )}
          {templateId && error && (
            <button
              type='button'
              className='inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
              style={{
                transitionDuration: reduceMotion ? '0s' : `${DURATION.fast}s`,
              }}
              aria-label='重试加载模板名称'
              onClick={() => refetch()}
            >
              <RotateCw className='size-3' aria-hidden />
            </button>
          )}
        </div>
      </AnimatedContent>
    </div>
  )
}
