import { LoadingRegion } from '@/components/loading-skeleton'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'

const gridFields = {
  basics: ['姓名', '电话', '邮箱'],
  job_intent: ['期望岗位', '意向城市', '期望薪资 (K/月)', '到岗时间'],
  application_info: ['报考院校', '报考专业'],
}

const fieldColumns = {
  basics: '@3xl/panel:grid-cols-3',
  job_intent: '@lg/panel:grid-cols-2 @5xl/panel:grid-cols-4',
  application_info: '@lg/panel:grid-cols-2',
}

function FieldSlot({
  label,
  compact = false,
}: {
  label: string
  compact?: boolean
}) {
  return (
    <div className='grid gap-2'>
      <span className='text-sm font-medium leading-none'>{label}</span>
      <Skeleton className={compact ? 'h-9 w-24 max-w-full' : 'h-9 w-full'} />
    </div>
  )
}

export function GridFormSkeleton({
  section,
  label,
}: {
  section: keyof typeof gridFields
  label: string
}) {
  return (
    <LoadingRegion label={`正在加载${label}`}>
      <div
        className={`grid grid-cols-1 items-start gap-4 ${fieldColumns[section]}`}
      >
        {gridFields[section].map((name) => (
          <FieldSlot key={name} label={name} compact={name === '到岗时间'} />
        ))}
      </div>
      {section === 'basics' && (
        <>
          <Skeleton className='mt-4 h-8 w-24' />
          <div className='mt-4 border-t pt-2'>
            <Skeleton className='h-9 w-28' />
          </div>
        </>
      )}
    </LoadingRegion>
  )
}

function RichFieldSlot({ label }: { label: string }) {
  return (
    <div className='grid gap-2'>
      <span className='text-sm font-medium leading-none'>{label}</span>
      <div
        aria-hidden
        className='skeleton-group mx-auto flex h-[300px] w-full max-w-[900px] flex-col overflow-hidden rounded-xl border [@media(max-width:768px)]:h-[260px] [@media(max-width:768px)]:rounded-lg [@media(max-width:480px)]:h-[230px] [@media(max-width:480px)]:flex-col-reverse'
      >
        <div className='flex h-11 items-center gap-3 border-b bg-muted/40 px-3 [@media(max-width:480px)]:border-t [@media(max-width:480px)]:border-b-0'>
          {Array.from({ length: 7 }, (_, index) => (
            <Skeleton
              key={index}
              className='size-5 bg-muted-foreground/10 last:ml-auto'
            />
          ))}
        </div>
        <div className='flex-1 space-y-3 px-6 py-4 min-[481px]:px-8 min-[481px]:py-6 min-[769px]:px-10 min-[769px]:py-8'>
          <Skeleton className='h-3 w-full' />
          <Skeleton className='h-3 w-2/3' />
        </div>
      </div>
    </div>
  )
}

const entryFields = {
  edu_background: ['学校', '专业', '就读时间', '学历', '教育背景描述'],
  work_experience: ['公司名称', '职位', '工作时间', '工作描述'],
  internship_experience: ['公司名称', '职位', '实习时间', '实习描述'],
  campus_experience: ['经历名称', '角色', '时间', '校园经历描述'],
  project_experience: ['项目名称', '参与角色', '项目时间', '项目经验描述'],
}

export function EntryFormSkeleton({
  section,
  label,
}: {
  section: keyof typeof entryFields
  label: string
}) {
  const fields = entryFields[section]

  return (
    <LoadingRegion label={'正在加载' + label} className='space-y-4'>
      <div
        className={cn(
          'grid gap-3 [&>*]:min-w-0',
          section === 'edu_background' ? 'grid-cols-2' : 'grid-cols-[3fr_2fr]',
        )}
      >
        {fields.slice(0, 2).map((name) => (
          <FieldSlot key={name} label={name} />
        ))}
      </div>
      <div className='grid gap-2'>
        <span className='text-sm font-medium leading-none'>{fields[2]}</span>
        <div className='grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2'>
          <Skeleton className='h-9' />
          <span className='text-xs text-muted-foreground'>至</span>
          <Skeleton className='h-9' />
          <div className='flex items-center gap-1.5'>
            <Skeleton className='size-4' />
            <span className='text-sm font-medium'>至今</span>
          </div>
        </div>
      </div>
      {section === 'edu_background' && <FieldSlot label='学历' />}
      <RichFieldSlot label={fields[fields.length - 1]} />
    </LoadingRegion>
  )
}

export function DescriptionFormSkeleton({
  label,
  tags,
}: {
  label: string
  tags?: string
}) {
  return (
    <LoadingRegion label={`正在加载${label}`} className='space-y-6'>
      <RichFieldSlot label={tags ? `${label}描述` : label} />
      {tags && (
        <>
          <div className='space-y-4'>
            <p className='text-sm font-medium leading-none'>快速添加{tags}</p>
            <div className='flex flex-wrap gap-2'>
              {[1, 2, 3, 4, 5, 6].map((key) => (
                <Skeleton key={key} className='h-8 w-16' />
              ))}
            </div>
          </div>
          <FieldSlot label={`添加自定义${tags}`} />
        </>
      )}
    </LoadingRegion>
  )
}
