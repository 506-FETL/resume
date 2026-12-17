import { motion } from 'motion/react'
import {
  BetweenVerticalStart,
  MoveVertical,
  Scan,
  CaseSensitive,
  Minus,
  Plus,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import {
  fontFamilyEnum,
  fontFamilyOptions,
  getFontFamilyCSS,
} from '@/lib/schema'
import useResumeConfigStore from '@/store/resume/config'
import { useResumeReviewStore } from '../../review-store'
import { SpacingSettings } from '../toolbar/spacing-settings'
import { FINE_SPACING_FIELDS } from '../toolbar/spacing-settings/fields'
import { TemplateRow } from './template-row'

const icons = {
  sectionSpacing: BetweenVerticalStart,
  lineHeight: MoveVertical,
  pageMargin: Scan,
}

function Adjustment({
  icon: Icon,
  label,
  value,
  min,
  max,
  step = 1,
  suffix = 'px',
  disabled,
  onChange,
}: {
  icon: LucideIcon
  label: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  disabled: boolean
  onChange: (value: number) => void
}) {
  const adjust = (delta: number) =>
    onChange(
      Math.max(min, Math.min(max, Number((value + delta * step).toFixed(4)))),
    )

  return (
    <div className='flex items-center gap-3 @max-[350px]/panel:gap-2 @min-[420px]/panel:gap-5'>
      <div className='flex items-center gap-2 text-sm whitespace-nowrap w-16 @min-[420px]/panel:w-24 shrink-0'>
        <Icon
          className='size-4 text-muted-foreground @max-[420px]/panel:hidden'
          aria-hidden
        />
        {label}
      </div>
      <Slider
        className='min-w-0 flex-1 h-9 cursor-pointer [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-thumb]]:border-black/20 [&_[data-slot=slider-thumb]]:shadow-sm [&_[data-slot=slider-thumb]]:ring-1 [&_[data-slot=slider-thumb]]:ring-black/5 [&_[data-slot=slider-thumb]]:hover:ring-foreground/15 [&_[data-slot=slider-thumb]]:focus-visible:ring-foreground/20'
        disabled={disabled}
        value={[value]}
        aria-label={label}
        aria-valuetext={value + suffix}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
      />
      <div className='flex items-center rounded-lg bg-muted/70 p-0.5'>
        <Button
          size='icon-sm'
          variant='ghost'
          className='size-7 max-md:size-8 hover:bg-background'
          aria-label={'减小' + label}
          disabled={disabled || value <= min}
          onClick={() => adjust(-1)}
        >
          <Minus className='size-3.5' />
        </Button>
        <span className='min-w-14 px-0.5 text-center text-sm font-medium tabular-nums'>
          {value}
          <span className='ml-0.5 text-xs font-normal text-muted-foreground'>
            {suffix}
          </span>
        </span>
        <Button
          size='icon-sm'
          variant='ghost'
          className='size-7 max-md:size-8 hover:bg-background'
          aria-label={'增大' + label}
          disabled={disabled || value >= max}
          onClick={() => adjust(1)}
        >
          <Plus className='size-3.5' />
        </Button>
      </div>
    </div>
  )
}

export default function LayoutPanel() {
  const reduced = useReducedMotion()
  const disabled = useResumeReviewStore((s) => s.active)
  const font = useResumeConfigStore((s) => s.font)
  const updateFont = useResumeConfigStore((s) => s.updateFont)
  const spacing = useResumeConfigStore((s) => s.spacing)
  const updateSpacing = useResumeConfigStore((s) => s.updateSpacing)

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : DURATION.base, ease: EASE.out }}
      className='divide-y px-4 pt-4 pb-6 @min-[420px]/panel:px-6'
    >
      <TemplateRow disabled={disabled} />
      <section className='space-y-3 py-5'>
        <h3 className='font-semibold'>字体</h3>
        <Select
          value={font.fontFamily}
          disabled={disabled}
          onValueChange={(value) => {
            const parsed = fontFamilyEnum.safeParse(value)

            if (parsed.success) updateFont({ fontFamily: parsed.data })
          }}
        >
          <SelectTrigger
            aria-label='字体样式'
            className='w-full h-11! gap-3 [&>[data-slot=select-value]]:flex-1'
          >
            <span
              aria-hidden
              style={{ fontFamily: getFontFamilyCSS(font.fontFamily) }}
              className='border-r pr-3 text-lg'
            >
              Aa 字
            </span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position='popper'>
            {fontFamilyOptions.map(({ value, label }) => (
              <SelectItem key={value} value={value} className='min-h-9'>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Adjustment
          icon={CaseSensitive}
          label='字号'
          value={font.fontSize}
          min={10}
          max={24}
          disabled={disabled}
          onChange={(fontSize) => updateFont({ fontSize })}
        />
      </section>
      <section className='space-y-3 pt-4'>
        <div className='flex items-center justify-between'>
          <h3 className='font-semibold'>间距与边距</h3>
          <SpacingSettings isMobile={false} disabled={disabled} precision />
        </div>
        {FINE_SPACING_FIELDS.map((field) => (
          <Adjustment
            key={field.key}
            min={field.min}
            max={field.max}
            suffix={field.suffix}
            icon={icons[field.key]}
            label={field.key === 'sectionSpacing' ? '栏目间距' : field.label}
            value={spacing[field.key]}
            step={field.key === 'lineHeight' ? 0.1 : 1}
            disabled={disabled}
            onChange={(v) => updateSpacing({ [field.key]: v })}
          />
        ))}
      </section>
    </motion.div>
  )
}
