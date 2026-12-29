import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { useEffect, useRef } from 'react'
import { inView } from 'motion/react'
import { Skeleton } from '@/components/ui/skeleton'
import useResumeListStore from '@/modules/resume/library/store'

export default function TemplateLabel({
  binding,
}: {
  binding?: ResumeTemplateBinding | null
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = binding?.templateId

  const resource = useResumeListStore((state) =>
    id ? state.templateNames[id] : undefined,
  )

  const load = useResumeListStore((state) => state.loadTemplateName)

  useEffect(() => {
    if (!id || !ref.current) return

    return inView(ref.current, () => {
      load(id)
    })
  }, [id, load])

  const label = resource?.status === 'ready' ? (resource.name ?? id) : id

  return (
    <div ref={ref} className='min-w-0 truncate' title={label}>
      {id && (!resource || resource.status === 'loading') ? (
        <Skeleton className='h-3 w-14' />
      ) : (
        (label ?? '未设置模板')
      )}
    </div>
  )
}
