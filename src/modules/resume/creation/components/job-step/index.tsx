import { useInfiniteQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { libraryQuery } from '@/modules/resume/library/store/library/queries'
import { normalizeResumeLibraryQuery } from '@/modules/resume/library/domain/search'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'
import { useTemplateName } from '@/modules/template/store/use-template-name'
import { useState } from 'react'
import { ChevronRight, FileText, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { isVariantSource } from '@/modules/resume/domain/variant/draft'
import { prepareVariantInput } from '@/modules/optimization/flows/components/jd-variant/hooks/use-generator'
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
  const { ref, name, loading } = useTemplateName(id)

  return (
    <span ref={ref} className='truncate'>
      {loading ? (
        <span
          aria-label='正在加载模板名称'
          className='inline-block h-3 w-14 rounded bg-muted'
        />
      ) : (
        name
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
  const query = useDebouncedValue(normalizeResumeLibraryQuery(search), 200)

  const page = useInfiniteQuery(
    libraryQuery(user?.id ?? null, 'all', query),
    client,
  )

  const listLoading = page.isFetching
  const listError = page.isError

  const matches =
    page.data?.pages.flatMap((p) => p.items.filter(isVariantSource)) ?? []

  function select(id: string, source: HTMLButtonElement) {
    if (jobContext && !jobContext.jdText?.trim()) {
      toast.info('请先在岗位中补充职位描述')

      return
    }

    // WebKit 点按按钮时不一定聚焦，岗位弹窗需在打开时识别创建入口。
    source.focus({ preventScroll: true })
    prepareVariantInput(id)
    useResumeListStore.getState().openDeriveFor(id)

    onClose()

    navigate(jobContext ? jobContextUrl('/resume', jobContext.id) : '/resume')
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
          <Button
            variant='outline'
            size='sm'
            onClick={() =>
              page.isFetchNextPageError ? page.fetchNextPage() : page.refetch()
            }
          >
            重新加载
          </Button>
        </div>
      )}
      {listLoading && !matches.length ? (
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
      {page.hasNextPage && !listError && (
        <Button
          variant='outline'
          size='sm'
          disabled={listLoading}
          onClick={() => page.fetchNextPage()}
        >
          加载更多简历
        </Button>
      )}
      {!listLoading && !listError && !matches.length && !page.hasNextPage && (
        <p
          role='status'
          className='py-12 text-center text-sm text-muted-foreground'
        >
          {query ? '未找到匹配的简历' : '暂无可改写的简历'}
        </p>
      )}
    </div>
  )
}
