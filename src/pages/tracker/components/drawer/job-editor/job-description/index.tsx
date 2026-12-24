import { CircleAlert, CircleCheck, ScanText, ShieldCheck } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { cn } from '@/lib/utils'
import type { EditorModel } from '../types'

const example = `职位名称：前端开发工程师
公司：字节跳动
工作地点：北京
月薪：22K – 35K
招聘批次：2027 届校招
来源：校园招聘官网

岗位职责
1. 参与飞书文档的前端开发，优化多人协作体验。
2. 负责编辑器组件的开发和性能优化。

任职要求
熟悉 TypeScript、React 和浏览器渲染机制。`

export function JobDescription({ model }: { model: EditorModel }) {
  const {
    formData,
    handleChange,
    submitting,
    extracting,
    extracted,
    extractError,
    extract,
  } = model

  const fieldId = model.mode + '-job-jd'
  const parseButtonRef = useRef<HTMLButtonElement>(null)
  const busy = useDelayedBusy(extracting)
  const hasText = Boolean(formData.jd_text.trim())

  const sample = () => {
    handleChange('jd_text', example)

    requestAnimationFrame(() =>
      parseButtonRef.current?.focus({ preventScroll: true }),
    )
  }

  return (
    <section className='min-w-0'>
      <div className='flex flex-wrap items-center justify-between gap-x-3'>
        <h3 className='text-[16.5px] font-semibold @min-[760px]/create:text-lg'>
          <label htmlFor={fieldId}>职位描述</label>
        </h3>
        <div className='flex items-center gap-3 text-indigo-600 dark:text-indigo-300'>
          {!hasText && model.mode === 'add' && (
            <Button
              type='button'
              variant='ghost'
              className='h-8 px-0.5 text-[13.5px] hover:text-inherit @min-[760px]/create:hidden'
              onClick={sample}
            >
              填入示例
            </Button>
          )}
          <Button
            type='button'
            variant='ghost'
            ref={parseButtonRef}
            className='h-8 gap-1.5 rounded-lg bg-indigo-500/10 px-2.5 text-[13.5px] font-semibold hover:bg-indigo-500/15 hover:text-inherit disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100'
            disabled={submitting || extracting || !hasText}
            aria-busy={extracting}
            aria-describedby={hasText ? 'jd-notice' : undefined}
            onClick={extract}
          >
            {busy ? <Spinner aria-hidden /> : <ScanText aria-hidden />}
            提取信息
          </Button>
        </div>
      </div>
      <div className='relative mt-3 h-[116px] @min-[760px]/create:mt-[15px] @min-[760px]/create:h-[387px]'>
        <Textarea
          id={fieldId}
          className='scrollbar-thin-subtle h-full resize-none rounded-xl px-[15px] py-2.5 text-sm leading-[23.5px] shadow-none [field-sizing:fixed] focus-visible:border-indigo-300 focus-visible:ring-3 focus-visible:ring-indigo-500/5 @min-[760px]/create:px-[19px] @min-[760px]/create:py-[17px] @min-[760px]/create:text-[15px]! @min-[760px]/create:leading-[1.76]'
          placeholder='粘贴招聘原文，或直接填写'
          maxLength={30000}
          value={formData.jd_text}
          onChange={(event) => handleChange('jd_text', event.target.value)}
          disabled={submitting}
        />
        {!hasText && model.mode === 'add' && (
          <div className='pointer-events-none absolute inset-x-0 top-[38%] hidden justify-items-center gap-1.5 @min-[760px]/create:grid'>
            <img
              alt=''
              className='h-20 w-[103px]'
              src='/tracker-art/paper.svg'
            />
            <Button
              type='button'
              variant='outline'
              className='pointer-events-auto h-[33px] rounded-lg px-3 text-[13.5px] text-indigo-600 shadow-none dark:text-indigo-300'
              onClick={sample}
            >
              填入示例原文
            </Button>
          </div>
        )}
      </div>
      <div className='mt-1 min-h-6 text-[12.5px] leading-5 text-muted-foreground @min-[760px]/create:mt-2.5'>
        {hasText && (
          <p id='jd-notice' className='flex items-center gap-1.5'>
            <ShieldCheck aria-hidden className='size-3.5 shrink-0' />
            提取时会将职位描述发送到在线识别服务。
          </p>
        )}
        {(extractError || extracted) && (
          <p
            role={extractError ? 'alert' : 'status'}
            className={cn(
              'flex items-center gap-1.5',
              extractError
                ? 'text-destructive'
                : 'text-emerald-700 dark:text-emerald-400',
            )}
          >
            {extractError ? (
              <CircleAlert aria-hidden className='size-3.5 shrink-0' />
            ) : (
              <CircleCheck aria-hidden className='size-3.5 shrink-0' />
            )}
            {extractError ||
              (formData.company && !formData.companyConfirmed
                ? '请选择已有公司或确认新建公司。'
                : '已完成提取，请核对职位信息。')}
          </p>
        )}
      </div>
    </section>
  )
}
