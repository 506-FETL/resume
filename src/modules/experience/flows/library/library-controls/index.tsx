import { useRef, type ReactNode } from 'react'
import {
  ClipboardPaste,
  Files,
  FileText,
  NotebookPen,
  Grid2X2,
  List,
  ListChecks,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { PageTitle } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'

const filters = [
  ['all', '全部', Files],
  ['files', '文件', FileText],
  ['paste', '文字', NotebookPen],
] as const

const views = [
  ['list', '列表视图', List],
  ['grid', '网格视图', Grid2X2],
] as const

type Filter = (typeof filters)[number][0]

type View = (typeof views)[number][0]

export function LibraryHeader({
  count = <Skeleton className='h-3 w-9' />,
  disabled = true,
  onPreload,
  onUpload,
}: {
  count?: ReactNode
  disabled?: boolean
  onPreload?: () => void
  onUpload?: (tab: 'files' | 'paste') => void
}) {
  // WebKit 点按按钮时不会自动移动焦点，弹窗需要记住实际入口。
  function open(trigger: HTMLButtonElement, tab: 'paste' | 'files') {
    trigger.focus({ preventScroll: true })
    onUpload?.(tab)
  }

  return (
    <header className='flex flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-x-2'>
      <PageTitle className='max-[360px]:text-[22px]'>职业档案</PageTitle>
      <div
        className='mr-auto text-xs text-muted-foreground tabular-nums sm:ml-1 sm:text-sm'
        aria-live='polite'
      >
        {count}
      </div>
      <Button
        variant='outline'
        disabled={disabled}
        className='@max-[440px]/workspace:size-9'
        title='粘贴文字'
        onPointerEnter={onPreload}
        onFocus={onPreload}
        onClick={(event) => open(event.currentTarget, 'paste')}
      >
        <ClipboardPaste />
        <span className='@max-[440px]/workspace:sr-only'>粘贴文字</span>
      </Button>
      <Button
        data-experience-upload
        disabled={disabled}
        className='max-[360px]:px-1.5 sm:px-4'
        onPointerEnter={onPreload}
        onFocus={onPreload}
        onClick={(event) => open(event.currentTarget, 'files')}
      >
        <Upload />
        上传资料
      </Button>
    </header>
  )
}

export function LibraryTools({
  resultsId,
  query = '',
  filter = 'all',
  view = 'list',
  selecting = false,
  disabled = true,
  canSelect,
  onQuery,
  onFilter,
  onView,
  onSelect,
}: {
  resultsId: string
  query?: string
  filter?: Filter
  view?: View
  selecting?: boolean
  disabled?: boolean
  canSelect?: boolean
  onQuery?: (value: string) => void
  onFilter?: (value: Filter) => void
  onView?: (value: View) => void
  onSelect?: (value: boolean) => void
}) {
  const searchRef = useRef<HTMLInputElement>(null)

  return (
    <div className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 @min-[680px]/workspace:grid-cols-[minmax(0,20rem)_1fr_auto_auto]'>
      <InputGroup className='col-start-1 row-start-1 rounded-lg shadow-none'>
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          ref={searchRef}
          className='sm:text-[13px]'
          aria-label='搜索资料名称'
          placeholder='搜索资料名称'
          value={query}
          disabled={disabled}
          onChange={(event) => onQuery?.(event.target.value)}
        />
        {query && (
          <InputGroupAddon align='inline-end'>
            <InputGroupButton
              aria-label='清除搜索'
              disabled={disabled}
              onClick={() => {
                searchRef.current?.focus({ preventScroll: true })
                onQuery?.('')
              }}
            >
              <X />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <Tabs
        className='@min-[680px]/workspace:justify-self-start'
        value={filter}
        onValueChange={(value) => onFilter?.(value as Filter)}
      >
        <TabsList aria-label='资料分类' className='gap-0.5 bg-transparent p-0'>
          {filters.map(([value, label, Icon]) => (
            <TabsTrigger
              key={value}
              value={value}
              id={resultsId + '-' + value}
              aria-controls={resultsId}
              data-experience-all={value === 'all' || undefined}
              disabled={disabled}
              className='flex-none gap-1.5 px-2 text-[13px] sm:px-3 sm:text-sm [&_[data-slot=tabs-indicator]]:bg-muted [&_[data-slot=tabs-indicator]]:shadow-none dark:[&_[data-slot=tabs-indicator]]:border-0'
            >
              <Icon className='hidden size-[15px] @min-[360px]/workspace:block' />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <Button
        variant='ghost'
        data-experience-selection
        aria-pressed={selecting}
        className='justify-self-end text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground @max-[360px]/workspace:px-1.5'
        disabled={disabled || (!selecting && !canSelect)}
        onClick={() => onSelect?.(!selecting)}
      >
        {selecting ? <X /> : <ListChecks />}
        {selecting ? '退出选择' : '批量选择'}
      </Button>
      <div
        role='group'
        aria-label='资料显示方式'
        className='col-start-2 row-start-1 flex justify-self-end gap-0.5 @min-[680px]/workspace:border-l @min-[680px]/workspace:pl-3 @min-[680px]/workspace:col-start-4'
      >
        {views.map(([value, label, Icon]) => (
          <Button
            key={value}
            variant='ghost'
            size='icon-sm'
            className='size-8 rounded-md text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground'
            aria-label={label}
            title={label}
            disabled={disabled}
            aria-pressed={view === value}
            onClick={() => onView?.(value)}
          >
            <Icon />
          </Button>
        ))}
      </div>
    </div>
  )
}
