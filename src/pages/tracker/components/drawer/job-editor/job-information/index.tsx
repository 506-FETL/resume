import {
  Banknote,
  Compass,
  Ellipsis,
  FileText,
  Layers2,
  Link2,
  Plus,
  X,
} from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Input } from '@/components/ui/input'
import ResourcePicker from '../../resource-picker'
import type { EditorModel } from '../types'
import { jobSalary } from '../job-profile'

const fields = [
  {
    key: 'salary',
    title: '月薪',
    Icon: Banknote,
    placeholder: '例如 15K – 20K',
  },
  {
    key: 'recruitment_batch',
    title: '批次',
    Icon: Layers2,
    placeholder: '例如 2027 届校招',
  },
  {
    key: 'source',
    title: '来源',
    Icon: Compass,
    placeholder: '官网、内推或招聘平台',
  },
  { key: 'job_url', title: '链接', Icon: Link2, placeholder: '粘贴职位链接' },
] as const

export function JobInformation({ model }: { model: EditorModel }) {
  const { formData, handleChange, handleResumeChange, submitting } = model

  const selectedRef = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()

  return (
    <section className='min-w-0 @min-[43rem]/detail:border-l @min-[43rem]/detail:pl-6'>
      <h3 className='mb-2 hidden h-8 items-center text-[15px] font-semibold @min-[43rem]/detail:flex'>
        职位信息
      </h3>
      {fields.map(({ key, title, Icon, placeholder }) => (
        <label
          key={key}
          className='grid h-10 min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center'
        >
          <span className='inline-flex items-center gap-2 text-sm text-muted-foreground'>
            <Icon aria-hidden className='size-4' />
            {title}
          </span>
          <Input
            className='rounded-none border-0 border-b border-transparent px-0 text-ellipsis shadow-none hover:border-input dark:bg-transparent'
            placeholder={placeholder}
            value={key === 'salary' ? jobSalary(formData) : formData[key]}
            disabled={submitting}
            onChange={(event) => handleChange(key, event.target.value)}
          />
        </label>
      ))}
      <div className='mt-4 border-t pt-4 @min-[43rem]/detail:mt-5 @min-[43rem]/detail:pt-5'>
        <div className='flex flex-wrap items-center justify-between gap-x-2'>
          <h3 className='text-[15px] font-semibold'>准备中的简历</h3>
          <div className='[&>button]:h-8 [&>button]:text-[13px] [&>button]:focus-visible:ring-inset'>
            <ResourcePicker
              id={model.mode + '-job-resume'}
              value={formData.resume_id || ''}
              compact={Boolean(formData.resume_id)}
              disabled={submitting}
              onChange={({ value, label }) => {
                handleResumeChange(value, label)

                requestAnimationFrame(() =>
                  selectedRef.current?.scrollIntoView?.({
                    block: 'nearest',
                    behavior: reduce ? 'instant' : 'smooth',
                  }),
                )
              }}
              triggerLabel={
                formData.resume_id ? (
                  <Ellipsis aria-hidden />
                ) : (
                  <>
                    <Plus aria-hidden />
                    选择简历
                  </>
                )
              }
            />
          </div>
        </div>
        {formData.resume_id && (
          <div
            ref={selectedRef}
            className='mt-2 flex min-w-0 items-center gap-2 text-sm'
          >
            <FileText
              aria-hidden
              className='size-4 shrink-0 text-muted-foreground'
            />
            <span
              className='min-w-0 flex-1 truncate'
              title={formData.resumeLabel}
            >
              {formData.resumeLabel ||
                (model.mode === 'edit' ? '已关联简历' : '已选择简历')}
            </span>
            <Button
              type='button'
              variant='ghost'
              size='icon-xs'
              className='focus-visible:ring-inset'
              aria-label='取消关联简历'
              disabled={submitting}
              onClick={() => handleResumeChange(null)}
            >
              <X aria-hidden />
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
