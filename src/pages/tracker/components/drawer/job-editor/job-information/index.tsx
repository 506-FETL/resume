import {
  Banknote,
  ChevronDown,
  Compass,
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
  { key: 'salary', title: '月薪', Icon: Banknote, placeholder: '填写月薪范围' },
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
    <section className='min-w-0 @min-[760px]/create:min-h-[477px] @min-[760px]/create:border-l @min-[760px]/create:pl-9'>
      <h3 className='mb-2 hidden text-[17px] font-semibold @min-[760px]/create:block'>
        职位信息
      </h3>
      {fields.map(({ key, title, Icon, placeholder }) => (
        <label
          key={key}
          className='grid h-[41px] min-w-0 grid-cols-[88px_minmax(0,1fr)] items-center @min-[760px]/create:h-12'
        >
          <span className='inline-flex items-center gap-2.5 text-sm text-muted-foreground'>
            <Icon aria-hidden className='size-4' />
            {title}
          </span>
          <Input
            className='rounded-none border-none px-0 text-ellipsis font-medium shadow-none placeholder:font-normal focus-visible:shadow-[0_1px_0_var(--color-indigo-300)] md:text-[14.5px] dark:bg-transparent'
            placeholder={placeholder}
            value={key === 'salary' ? jobSalary(formData) : formData[key]}
            disabled={submitting}
            onChange={(event) => handleChange(key, event.target.value)}
          />
        </label>
      ))}
      <div className='mt-[14px] border-t pt-[13px] pb-2 @min-[760px]/create:mt-[19px] @min-[760px]/create:pt-[23px]'>
        <div className='flex flex-wrap items-center justify-between gap-x-2'>
          <h3 className='text-base font-semibold'>准备中的简历</h3>
          <div className='[&>button]:h-8 [&>button]:justify-end [&>button]:gap-1 [&>button]:border-transparent [&>button]:bg-transparent [&>button]:px-0.5 [&>button]:font-medium [&>button]:text-indigo-600 [&>button]:shadow-none dark:[&>button]:text-indigo-300'>
            <ResourcePicker
              id={model.mode + '-job-resume'}
              value={formData.resume_id || ''}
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
                  <>
                    更换<span className='sr-only'>简历</span>
                    <ChevronDown aria-hidden className='size-3.5' />
                  </>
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
          <div ref={selectedRef} className='min-w-0'>
            <div
              aria-hidden
              className='mt-3 hidden h-[144px] place-items-center rounded-xl bg-muted @min-[760px]/create:grid'
            >
              <img src='/tracker-art/paper.svg' alt='' className='h-20' />
            </div>
            <div className='mt-1 flex items-center gap-1 text-sm'>
              <span
                className='min-w-0 flex-1 truncate font-medium text-foreground/75'
                title={formData.resumeLabel}
              >
                {formData.resumeLabel ||
                  (model.mode === 'edit' ? '已关联简历' : '已选择简历')}
              </span>
              <Button
                type='button'
                variant='ghost'
                size='icon-xs'
                aria-label='取消关联简历'
                disabled={submitting}
                onClick={() => handleResumeChange(null)}
              >
                <X aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
