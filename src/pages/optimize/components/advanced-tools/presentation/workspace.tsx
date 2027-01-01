import type { PropsWithChildren, ReactNode } from 'react'
import { Check, Copy, SquarePen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function Workspace({
  side,
  children,
  className,
}: PropsWithChildren<{ side: ReactNode; className?: string }>) {
  return (
    <div
      className={cn(
        'min-h-0 min-w-0 flex-1 overflow-y-auto border-t overscroll-contain wrap-anywhere md:grid md:grid-cols-[minmax(16rem,43%)_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden',
        className,
      )}
    >
      <aside className='min-w-0 space-y-5 border-b bg-muted/25 p-4 md:overflow-y-auto md:border-r md:border-b-0 md:p-6 lg:px-7'>
        {side}
      </aside>
      <div className='min-w-0 space-y-6 p-4 pb-8 md:overflow-y-auto md:p-6 lg:px-7'>
        {children}
      </div>
    </div>
  )
}

export function EditResume({ id }: { id: string }) {
  const [params] = useSearchParams()
  const job = useJobContextStore((state) => state.context)

  const to =
    job && job.resumeId === id && job.id === params.get('jobId')
      ? jobContextUrl('/resume/editor', job.id, { resumeId: id })
      : '/resume/editor?resumeId=' + encodeURIComponent(id)

  return (
    <Button asChild variant='outline' size='sm'>
      <Link to={to}>
        <SquarePen />
        编辑简历
      </Link>
    </Button>
  )
}

export function CopyText({
  text,
  label = '复制',
  className,
}: {
  text: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return

    const timer = setTimeout(() => setCopied(false), 1800)

    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Button
      size='sm'
      variant='outline'
      className={className}
      disabled={!text.trim()}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
        } catch {
          toast.error('无法访问剪贴板，请选中文字后手动复制')
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
      <span aria-live='polite'>{copied ? '已复制' : label}</span>
    </Button>
  )
}
