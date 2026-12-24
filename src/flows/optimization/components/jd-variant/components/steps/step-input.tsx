import { ChevronDown, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { MIN_JD_CHARS } from '@/modules/optimization/domain/variant/limits'

export interface RecentJd {
  snippet: string
  full: string
}

export interface StepInputProps {
  value: string
  onChange: (next: string) => void
  recentJds: RecentJd[]
  sourceResume?: { display_name?: string; description?: string } | null
}

const SAMPLE_JD = `职位：前端工程师
要求：3 年以上 React 经验，熟悉 TypeScript 和前端状态管理，能独立完成业务模块的开发与测试。`

export function StepInput({
  value,
  onChange,
  recentJds,
  sourceResume,
}: StepInputProps) {
  const reduced = useReducedMotion()
  const trimmedLen = value.trim().length
  const remaining = MIN_JD_CHARS - trimmedLen
  const tooShort = trimmedLen > 0 && remaining > 0

  return (
    <FieldGroup className='gap-5'>
      {sourceResume && (
        <div className='flex items-center gap-3 rounded-lg bg-muted/50 px-4 py-3'>
          <FileText
            aria-hidden
            className='size-5 shrink-0 text-muted-foreground'
          />
          <div className='min-w-0 space-y-0.5 text-sm'>
            <p className='text-xs text-muted-foreground'>原简历</p>
            <p className='flex items-baseline gap-2'>
              <span className='truncate font-medium'>
                {sourceResume.display_name || '未命名简历'}
              </span>
              {sourceResume.description && (
                <span className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
                  {sourceResume.description}
                </span>
              )}
            </p>
          </div>
        </div>
      )}
      <Field className='gap-2'>
        <Collapsible>
          <div className='flex flex-wrap items-center justify-between gap-1'>
            <FieldLabel className='w-auto' htmlFor='jd-input'>
              目标岗位的职位描述
            </FieldLabel>
            <CollapsibleTrigger asChild>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='group -mr-2 text-xs text-muted-foreground'
              >
                查看示例
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'size-3.5 group-data-[state=open]:rotate-180',
                    !reduced &&
                      'transition-transform duration-(--ui-motion-fast)',
                  )}
                />
              </Button>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent
            style={reduced ? { animationDuration: '0s' } : undefined}
          >
            <p className='my-2 rounded-lg bg-muted/50 p-3 text-sm leading-6 whitespace-pre-wrap'>
              {SAMPLE_JD}
            </p>
          </CollapsibleContent>
        </Collapsible>
        <InputGroup
          className={cn('rounded-xl shadow-none', reduced && 'transition-none')}
        >
          <InputGroupTextarea
            id='jd-input'
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={8}
            placeholder='粘贴岗位职责和任职要求'
            className='h-[clamp(8rem,24dvh,12rem)] flex-none resize-none px-4 pt-3 leading-6'
            aria-describedby='jd-count'
          />
          <InputGroupAddon
            align='block-end'
            className='justify-between gap-2 px-4 pb-3 text-xs font-normal'
          >
            <span
              id='jd-count'
              aria-live='polite'
              className={cn(
                'tabular-nums',
                tooShort && 'text-amber-700 dark:text-amber-300',
              )}
            >
              {tooShort
                ? '还差 ' + remaining + ' 字'
                : trimmedLen
                  ? trimmedLen + ' 字'
                  : '至少 ' + MIN_JD_CHARS + ' 字'}
            </span>
          </InputGroupAddon>
        </InputGroup>
      </Field>
      {recentJds.length > 0 && (
        <Field>
          <FieldLabel>最近使用</FieldLabel>
          <div className='flex flex-wrap gap-2'>
            {recentJds.slice(0, 3).map((jd) => (
              <Button
                key={jd.snippet}
                type='button'
                size='xs'
                variant='outline'
                onClick={() => onChange(jd.full)}
                aria-label={`复用 JD：${jd.snippet}`}
                className='max-w-full'
              >
                <span className='truncate'>{jd.snippet}</span>
              </Button>
            ))}
          </div>
        </Field>
      )}
    </FieldGroup>
  )
}
