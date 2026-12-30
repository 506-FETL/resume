import { useTemplateName } from '@/modules/template/store/use-template-name'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { Skeleton } from '@/components/ui/skeleton'

export default function TemplateLabel({
  binding,
}: {
  binding?: ResumeTemplateBinding | null
}) {
  const { ref, name: label, loading } = useTemplateName(binding?.templateId)

  return (
    <div ref={ref} className='min-w-0 truncate' title={label}>
      {loading ? <Skeleton className='h-3 w-14' /> : (label ?? '未设置模板')}
    </div>
  )
}
