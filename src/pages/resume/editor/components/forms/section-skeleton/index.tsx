import { LoadingRegion } from '@/components/loading-skeleton'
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
        className='relative mx-auto h-[calc(clamp(140px,21dvh,216px)+44px)] w-full overflow-hidden rounded-lg border p-3'
      >
        <Skeleton className='h-7 w-full' />
        <Skeleton className='mt-6 h-3 w-2/3' />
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
      <div className='grid grid-cols-2 gap-3'>
        {fields.slice(0, 2).map((name) => (
          <FieldSlot key={name} label={name} />
        ))}
      </div>
      <div className='grid gap-2'>
        <span className='text-sm font-medium'>{fields[2]}</span>
        <div className='grid grid-cols-[1fr_1fr_auto] gap-3'>
          <Skeleton className='h-9' />
          <Skeleton className='h-9' />
          <Skeleton className='h-9 w-12' />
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
