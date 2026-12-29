import { useEffect, useRef, useState } from 'react'
import { ChevronRight, FileText, Search } from 'lucide-react'
import { inView } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  prepareVariantInput,
  isVariantSource,
} from '@/modules/optimization/flows/components/jd-variant/hooks/use-generator'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { cn } from '@/lib/utils'
import useResumeListStore from '@/modules/resume/library/store'
import useUserStore from '@/modules/identity/store'
import { formatDate } from '@/utils/date'

function TemplateName({ id }: { id: string }) {
  const labelRef = useRef<HTMLSpanElement>(null)
  const resource = useResumeListStore((state) => state.templateNames[id])
  const load = useResumeListStore((state) => state.loadTemplateName)

  useEffect(() => {
    if (!labelRef.current) return

    return inView(labelRef.current, () => {
      load(id)
    })
  }, [load, id])

  return (
    <span ref={labelRef} className='truncate'>
      {!resource || resource.status === 'loading' ? (
        <span
          aria-label='正在加载模板名称'
          className='inline-block h-3 w-14 rounded bg-muted'
        />
      ) : (
        (resource.status === 'ready' && resource.name) || id
      )}
    </span>
  )
}

export function CreationJob({ onClose }: { onClose: () => void }) {
  const user = useUserStore((state) => state.currentUser)
  const jobContext = useJobContextStore((state) => state.context)
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const reduced = useReducedMotion()
  const listLoading = useResumeListStore((s) => s.libraryOptionsLoading)
  const listError = useResumeListStore((s) => s.libraryOptionsError)
  const loadOptions = useResumeListStore((s) => s.loadLibraryOptions)
  const options = useResumeListStore((s) => s.libraryOptions)
  const accountId = useResumeListStore((s) => s.libraryAccountId)
  const generation = useResumeListStore((s) => s.libraryGeneration)
  const accountMatches = accountId === (user?.id ?? null)

  const resumes = accountMatches ? options.filter(isVariantSource) : []

  const query = search.trim().toLowerCase()

  const matches = resumes.filter((resume) =>
    [resume.display_name || '未命名简历', resume.description].some((text) =>
      text?.toLowerCase().includes(query),
    ),
  )

  function select(id: string, source: HTMLButtonElement) {
    if (generation !== useResumeListStore.getState().libraryGeneration) return
    if (jobContext && !jobContext.jdText?.trim()) {
      toast.info('请先在岗位中补充职位描述')

      return
    }

    // WebKit 点按按钮时不一定聚焦，岗位弹窗需在打开时识别创建入口。
    source.focus({ preventScroll: true })
    prepareVariantInput(id)
    useResumeListStore.getState().openDeriveFor(id)

    const { deriveRequestId } = useResumeListStore.getState()

    onClose()

    navigate(jobContext ? jobContextUrl('/resume', jobContext.id) : '/resume', {
      state: { deriveRequestId },
    })
  }

  return (
    <div data-creation-job-source className='space-y-2'>
      <div className='sticky top-0 z-10 bg-background py-1'>
        <InputGroup className='h-10 rounded-lg shadow-none'>
          <InputGroupInput
            type='search'
            aria-label='搜索简历'
            placeholder='搜索简历名称或描述'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
        </InputGroup>
      </div>
      {listError && (
        <div
          role='alert'
          className='flex flex-wrap items-center justify-between gap-2 py-3 text-sm'
        >
          <span>简历列表加载失败</span>
          <Button variant='outline' size='sm' onClick={() => loadOptions(true)}>
            重新加载
          </Button>
        </div>
      )}
      {!accountMatches || (listLoading && !resumes.length) ? (
        <ContentSkeleton label='正在读取简历选项' rows={3} className='px-0' />
      ) : (
        <ul className='divide-y'>
          {matches.map((resume) => {
            const title = resume.display_name || '未命名简历'
            const templateId = resume.templateBinding?.templateId

            return (
              <li key={resume.resume_id} className='py-1'>
                <Button
                  variant='ghost'
                  type='button'
                  className={cn(
                    'h-auto w-full justify-start gap-3 rounded-lg px-2 py-3 text-left focus-visible:ring-inset',
                    reduced && 'transition-none',
                  )}
                  onClick={(event) =>
                    select(resume.resume_id, event.currentTarget)
                  }
                >
                  <FileText
                    className='size-5 text-muted-foreground'
                    aria-hidden
                  />
                  <span className='flex min-w-0 flex-1 flex-col gap-1'>
                    <span className='flex items-baseline gap-2'>
                      <span className='truncate' title={title}>
                        {title}
                      </span>
                      {resume.description && (
                        <span
                          title={resume.description}
                          className='min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground'
                        >
                          {resume.description}
                        </span>
                      )}
                    </span>
                    <span className='flex items-center gap-2 text-xs font-normal text-muted-foreground'>
                      {templateId && <TemplateName id={templateId} />}
                      <span className='shrink-0 tabular-nums'>
                        {formatDate(
                          resume.updated_at || resume.created_at,
                          'YYYY.MM.DD HH:mm',
                        )}{' '}
                        更新
                      </span>
                    </span>
                  </span>
                  <ChevronRight aria-hidden className='text-muted-foreground' />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {accountMatches && !listLoading && !listError && !matches.length && (
        <p
          role='status'
          className='py-12 text-center text-sm text-muted-foreground'
        >
          {resumes.length ? '未找到匹配的简历' : '暂无可改写的简历'}
        </p>
      )}
    </div>
  )
}
