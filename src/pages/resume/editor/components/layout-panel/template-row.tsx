import { Check, RefreshCw, Undo2 } from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  themeOptions,
  themeColorMap,
} from '@/modules/resume/contracts/schema/config/theme'
import { templateKey } from '@/modules/template/contracts/catalog-keys'
import { cn } from '@/lib/utils'
import useResumeConfigStore from '@/store/resume/config'
import useResumeStore from '@/store/resume/form'
import { useResumeTemplateStore } from '@/store/resume-template'
import { useTemplateCatalogEntry } from '../../hooks/templates/use-template-catalog-entry'
import { useTemplateCatalogDetails } from '../../template-switch/const'
import { useTemplateSwitchStore } from '../../template-switch/store'
import TemplateSwitchDialog from '../template-switch-dialog'

function PaperSample({ color, columns }: { color: string; columns: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox='0 0 62 76'
      className='w-14 shrink-0 drop-shadow-xs'
      style={{ color }}
    >
      <rect
        x='9'
        y='5'
        width='46'
        height='65'
        rx='4'
        fill='currentColor'
        fillOpacity='.15'
        transform='rotate(7 32 38)'
      />
      <rect
        x='4.5'
        y='5.5'
        width='46'
        height='65'
        rx='3.5'
        fill='white'
        stroke='#d4d4d4'
      />
      <path d='M11 13h17' stroke='currentColor' strokeWidth='3' />
      <path d='M11 18h23' stroke='#c7c7c7' strokeWidth='1.5' />
      <rect
        x='38'
        y='11'
        width='7'
        height='9'
        rx='1'
        fill='currentColor'
        fillOpacity='.25'
      />
      {columns && (
        <rect
          x='10'
          y='24'
          width='10'
          height='40'
          rx='1'
          fill='currentColor'
          fillOpacity='.18'
        />
      )}
      {[25, 40, 55].map((y) => (
        <g
          key={y}
          transform={
            'translate(' +
            (columns ? 23 : 11) +
            ' ' +
            y +
            ') scale(' +
            (columns ? 0.65 : 1) +
            ' 1)'
          }
        >
          <path d='M0 0h11' stroke='currentColor' strokeWidth='2' />
          <path d='M0 4h34M0 7h30' stroke='#c4c9cf' strokeWidth='1.5' />
        </g>
      ))}
    </svg>
  )
}

export function TemplateRow({ disabled }: { disabled: boolean }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const binding = useResumeStore((s) => s.templateBinding)
  const current = useTemplateCatalogEntry(binding?.templateId)

  const definition = useResumeTemplateStore((s) =>
    binding ? s.definitions[templateKey(binding)] : undefined,
  )

  const undo = useTemplateSwitchStore((s) => s.undoRecord)
  const theme = useResumeConfigStore((s) => s.theme.theme)
  const updateTheme = useResumeConfigStore((s) => s.updateTheme)

  const color =
    theme === 'default' && definition?.status === 'ready'
      ? definition.data.tokens.primary
      : themeColorMap[theme].primaryColor

  const category = current.item?.category

  return (
    <section aria-label='模板与配色' className='space-y-3 pb-4'>
      <div className='flex items-center gap-3'>
        <PaperSample
          color={color}
          columns={!!category?.layout.includes('双')}
        />
        <div className='min-w-0 flex-1'>
          {!current.item && current.error && binding ? (
            <Button
              variant='ghost'
              size='sm'
              onClick={() =>
                useTemplateCatalogDetails
                  .getState()
                  .load(binding.templateId, true)
              }
            >
              重新加载模板
            </Button>
          ) : binding && current.item === undefined ? (
            <Skeleton className='h-5 w-24' />
          ) : (
            <h3 className='font-semibold truncate' title={current.item?.name}>
              {current.item?.name ?? '当前模板'}
            </h3>
          )}
          {category && (
            <div className='mt-1 text-xs text-muted-foreground'>
              {[category.layout, category.style].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        <Button
          ref={triggerRef}
          variant='outline'
          size='sm'
          className='max-md:h-9'
          disabled={disabled || !binding}
          onClick={() => useTemplateSwitchStore.getState().openDialog('layout')}
        >
          <RefreshCw className='size-3.5' />
          更换模板
        </Button>
        <TemplateSwitchDialog triggerRef={triggerRef} origin='layout' />
      </div>
      {undo && (
        <Button
          variant='ghost'
          size='sm'
          disabled={disabled}
          onClick={() => {
            if (
              useTemplateSwitchStore.getState().undoTemplate(undo.operationId)
            )
              toast.success('已撤销模板更换')
            else toast.info('简历状态已变化，无法撤销这次更换')
          }}
        >
          <Undo2 />
          撤销上次更换
        </Button>
      )}
      <div
        className='flex items-center justify-between gap-1'
        role='group'
        aria-label='主题色'
      >
        <span className='text-sm whitespace-nowrap'>主题色</span>
        <div className='flex gap-0.5 @min-[400px]/panel:gap-1.5'>
          {themeOptions.map(({ value, label }) => {
            const selected = value === theme
            const auto = value === 'default'

            return (
              <Button
                type='button'
                variant='ghost'
                key={value}
                size='icon'
                className='rounded-full @max-[350px]/panel:size-8'
                aria-pressed={selected}
                aria-label={label}
                title={label}
                disabled={disabled}
                onClick={() => updateTheme({ theme: value })}
              >
                <span
                  className={cn(
                    'grid place-items-center rounded-full size-6 text-white ring-1 ring-foreground/10 ring-offset-background',
                    selected && 'ring-2 ring-foreground ring-offset-2',
                    auto &&
                      'bg-linear-to-br from-white from-50% to-zinc-800 to-50%',
                  )}
                  style={{ backgroundColor: themeColorMap[value].primaryColor }}
                >
                  {selected && !auto && (
                    <Check strokeWidth={3} className='size-3.5' />
                  )}
                </span>
              </Button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
