import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

const gridFields = {
  basics: [
    '您的姓名',
    '性别',
    '出生年月',
    '工作年限',
    '联系方式',
    '联系邮箱',
    '婚姻状况',
    '身高(cm)',
    '体重(kg)',
    '民族',
    '籍贯',
    '政治面貌',
  ],
  job_intent: ['期望岗位', '意向城市', '期望薪资 (K/月)', '到岗时间'],
  application_info: ['报考院校', '报考专业'],
}

const fieldColumns = {
  basics: '@lg/panel:grid-cols-2 @3xl/panel:grid-cols-3 @5xl/panel:grid-cols-4',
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
      {section === 'basics' && (
        <div className='mb-6 flex items-start gap-4'>
          <Skeleton className='h-24 w-18 shrink-0' />
          <div className='min-w-0 space-y-2'>
            <p className='text-sm font-medium'>简历照片</p>
            <Skeleton className='h-4 w-52 max-w-full' />
            <Skeleton className='h-8 w-22' />
          </div>
        </div>
      )}
      <div
        className={`grid grid-cols-1 items-start gap-4 ${fieldColumns[section]}`}
      >
        {gridFields[section].map((name) => (
          <FieldSlot
            key={name}
            label={name}
            compact={[
              '性别',
              '工作年限',
              '婚姻状况',
              '身高(cm)',
              '体重(kg)',
              '政治面貌',
              '到岗时间',
            ].includes(name)}
          />
        ))}
      </div>
      {section === 'basics' && (
        <div className='mt-6 border-t pt-6'>
          <Skeleton className='mb-6 size-9 md:h-8 md:w-28' />
        </div>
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
        className='relative mx-auto h-[300px] w-full max-w-[900px] overflow-hidden rounded-xl border p-3 max-[768px]:h-[260px] max-[480px]:h-[230px]'
      >
        <Skeleton className='h-7 w-full max-[480px]:absolute max-[480px]:inset-x-3 max-[480px]:bottom-2 max-[480px]:w-auto' />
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
  count,
}: {
  section: keyof typeof entryFields
  label: string
  count: number
}) {
  const fields = entryFields[section]

  return (
    <LoadingRegion label={`正在加载${label}`} className='space-y-6'>
      {Array.from({ length: Math.min(count, 2) }, (_, index) => (
        <div key={index} className='space-y-4'>
          <div className='flex h-8 items-center justify-between'>
            <span className='text-sm font-medium text-muted-foreground'>
              {label}
              {count > 1 && `#${index + 1}`}
            </span>
            <Skeleton className='size-8' />
          </div>
          {fields.slice(0, -1).map((name) =>
            name.endsWith('时间') ? (
              <div key={name} className='grid gap-2'>
                <span className='text-sm font-medium leading-none'>{name}</span>
                <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
                  <Skeleton className='h-9 w-full @lg/panel:w-28' />
                  <Skeleton className='h-9 w-full @lg/panel:w-28' />
                  <Skeleton className='my-2 h-5 w-12' />
                </div>
              </div>
            ) : (
              <FieldSlot key={name} label={name} compact={name === '学历'} />
            ),
          )}
          <RichFieldSlot label={fields[fields.length - 1]} />
        </div>
      ))}
      {count <= 2 && <Skeleton className='h-8 w-full md:h-9 @lg/panel:w-30' />}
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
