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
        <h3 className='text-base font-semibold'>
          <label htmlFor={fieldId}>职位描述</label>
        </h3>
        <div className='flex items-center gap-1.5'>
          {!hasText && model.mode === 'add' && (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='text-[13px] text-muted-foreground'
              disabled={submitting}
              onClick={sample}
            >
              填入示例
            </Button>
          )}
          <Button
            type='button'
            variant='outline'
            size='sm'
            ref={parseButtonRef}
            className='gap-1.5 text-[13px] focus-visible:ring-inset'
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
      <Textarea
        id={fieldId}
        className='scrollbar-thin-subtle mt-2 h-32 resize-none field-sizing-fixed px-3 py-2.5 text-sm leading-6 shadow-none @min-[43rem]/detail:mt-3 @min-[43rem]/detail:h-[clamp(18rem,45dvh,32rem)] @min-[43rem]/detail:px-4 @min-[43rem]/detail:py-3'
        placeholder='粘贴招聘原文，或直接填写'
        maxLength={30000}
        value={formData.jd_text}
        onChange={(event) => handleChange('jd_text', event.target.value)}
        disabled={submitting}
      />
      <div className='mt-1.5 text-xs leading-5 text-muted-foreground empty:hidden'>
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
              extractError ? 'text-destructive' : 'text-foreground',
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
