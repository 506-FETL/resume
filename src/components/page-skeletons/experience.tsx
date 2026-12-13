import { ArrowLeft, Grid2X2, List, Search, Upload } from 'lucide-react'
import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { OriginalPreviewPlaceholder } from '@/features/experience-sources/original-preview/placeholder'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EXPERIENCE_GRID_CLASS } from '@/features/experience-sources/appearance'

export function ExperienceReadingSkeleton({
  search,
  blockId,
}: {
  search: string
  blockId?: string
}) {
  const params = new URLSearchParams(search)

  const kind = blockId
    ? 'text'
    : params.get('sheet')
      ? 'spreadsheet'
      : Number(params.get('page')) > 0
        ? 'pdf'
        : 'text'

  return (
    <PageLayout workspace aria-busy='true' aria-label='正在打开资料原文'>
      <div className='shrink-0'>
        <Button variant='ghost' size='sm' disabled>
          <ArrowLeft />
          返回资料库
        </Button>
      </div>
      <div className='mx-auto w-full max-w-[65ch] space-y-4 px-1'>
        <Skeleton className='h-8 w-1/2' />
        <Skeleton className='h-4 w-1/3' />
        <OriginalPreviewPlaceholder kind={kind} />
      </div>
    </PageLayout>
  )
}

export function ExperienceRowsSkeleton({
  view = 'grid',
}: {
  view?: 'grid' | 'list'
}) {
  return (
    <div
      aria-label='正在读取资料'
      className={view === 'grid' ? EXPERIENCE_GRID_CLASS : 'space-y-3'}
    >
      {Array.from({ length: view === 'grid' ? 10 : 5 }, (_, index) => (
        <div
          key={index}
          aria-hidden
          className={
            view === 'grid'
              ? 'flex min-h-56 flex-col gap-3 rounded-xl border border-border/70 p-4'
              : 'flex items-center gap-3 rounded-lg p-3'
          }
        >
          <Skeleton className='size-9 shrink-0 rounded-lg' />
          <div className={view === 'grid' ? 'space-y-3' : 'flex-1 space-y-2'}>
            <Skeleton className='h-5 w-3/4' />
            <Skeleton className='h-3 w-1/2' />
            <Skeleton
              className={view === 'grid' ? 'h-12 w-full' : 'h-3 w-full'}
            />
          </div>
          {view === 'grid' && <Skeleton className='mt-auto h-3 w-28' />}
        </div>
      ))}
    </div>
  )
}

export function ExperiencePageSkeleton() {
  return (
    <PageLayout workspace className='gap-5'>
      <div className='flex shrink-0 flex-col gap-(--page-section-gap)'>
        <PageHeader
          title='职业档案'
          actions={
            <>
              <Button variant='outline' disabled>
                粘贴文字
              </Button>
              <Button disabled>
                <Upload />
                上传资料
              </Button>
            </>
          }
        />
        <div className='grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 @min-[700px]/workspace:grid-cols-[auto_minmax(0,1fr)_auto]'>
          <Tabs value='all'>
            <TabsList variant='line'>
              <TabsTrigger value='all' disabled>
                全部
              </TabsTrigger>
              <TabsTrigger value='files' disabled>
                文件
              </TabsTrigger>
              <TabsTrigger value='paste' disabled>
                文字
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <InputGroup className='col-span-2 row-start-2 @min-[700px]/workspace:col-span-1 @min-[700px]/workspace:col-start-2 @min-[700px]/workspace:row-start-1 @min-[700px]/workspace:max-w-sm @min-[700px]/workspace:justify-self-end'>
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput placeholder='搜索资料名称' disabled />
          </InputGroup>
          <ButtonGroup
            aria-label='资料显示方式'
            className='col-start-2 row-start-1 @min-[700px]/workspace:col-start-3'
          >
            <Button
              variant='outline'
              size='icon'
              disabled
              aria-label='网格视图'
            >
              <Grid2X2 />
            </Button>
            <Button
              variant='outline'
              size='icon'
              disabled
              aria-label='列表视图'
            >
              <List />
            </Button>
          </ButtonGroup>
        </div>
      </div>
      <div className='flex min-h-8 shrink-0 items-center justify-between gap-3 text-xs text-muted-foreground'>
        <Skeleton className='h-3 w-20' />
        <div className='flex items-center gap-3'>
          <span className='hidden @min-[400px]/workspace:block'>最近更新</span>
          <Button variant='ghost' size='sm' disabled>
            批量选择
          </Button>
        </div>
      </div>
      <div className='min-h-0 flex-1 overflow-hidden px-0.5 py-0.5'>
        <ExperienceRowsSkeleton />
      </div>
    </PageLayout>
  )
}
