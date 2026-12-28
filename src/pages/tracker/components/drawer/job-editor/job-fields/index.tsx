import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { Building2, MapPin } from 'lucide-react'
import { useState } from 'react'
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { COMMON_CITIES, COMMON_POSITIONS } from '../../../../const'
import { CompanyLogo } from '../../../company-logo'
import { CompanyBrand } from '../../../company-brand'
import { CompanyPicker } from '../../company-picker'
import type { EditorModel } from '../types'

type FieldProps = {
  model: EditorModel
  quick?: ViewMode
}

const fieldStyle =
  'rounded-none border-0 border-b border-transparent shadow-none hover:border-input focus-within:border-ring dark:bg-transparent [&>input]:h-full [&>input]:px-0! [&>input]:py-0 [&>input]:text-ellipsis [&>input]:placeholder:font-medium'

function JobCombobox({
  model,
  quick,
  field,
}: FieldProps & { field: 'position' | 'location' }) {
  const title = field === 'position'
  const label = title ? '职位名称' : '工作地点'
  const value = model.formData[field]
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const options = title ? COMMON_POSITIONS : COMMON_CITIES
  const query = value.trim().toLocaleLowerCase()

  const matches = options.filter((item) =>
    item.toLocaleLowerCase().includes(query),
  )

  return (
    <Combobox
      items={options}
      filteredItems={matches}
      open={open && matches.length > 0}
      onOpenChange={setOpen}
      inputValue={value}
      value={value || null}
      onInputValueChange={(input, details) => {
        if (details.reason === 'input-change') model.handleChange(field, input)
      }}
      onValueChange={(next) => {
        if (next !== null) model.handleChange(field, next)
      }}
    >
      <ComboboxInput
        onBlur={() => {
          if (!matches.length) setOpen(false)
        }}
        aria-label={label}
        id={`${model.mode}-${field}`}
        aria-required={title || undefined}
        placeholder={label}
        showTrigger={false}
        disabled={model.submitting}
        className={cn(
          fieldStyle,
          '[&>[data-slot=input-group-addon]]:hidden',
          title
            ? quick
              ? 'h-6 [&>input]:text-[15px]! [&>input]:font-semibold'
              : 'h-8 [&>input]:text-[21px]! [&>input]:font-semibold [&>input]:tracking-tight @min-[43rem]/detail:h-9 @min-[43rem]/detail:[&>input]:text-2xl!'
            : 'h-7 w-36 max-w-full [&>input]:text-[13px]! [&>input]:text-foreground/75',
        )}
      />
      <ComboboxContent
        className='min-w-52'
        style={{ animationDuration: `${reduce ? 0 : DURATION.fast}s` }}
      >
        <ComboboxList>
          {(option: string) => (
            <ComboboxItem key={option} value={option}>
              {option}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

export function JobMark({ model, quick }: FieldProps) {
  const { formData, handleChange } = model

  const className = cn(
    'shrink-0',
    quick
      ? 'mt-0.5 size-6 rounded'
      : 'size-[35px] rounded-lg @min-[43rem]/detail:size-[43px] [@media(pointer:coarse)]:size-11',
  )

  if (model.mode === 'edit')
    return (
      <span className={className}>
        <CompanyLogo
          company={formData.company}
          logo={formData.company_logo}
          icon={Building2}
          letterClassName='text-xl'
        />
      </span>
    )

  return (
    <CompanyBrand
      company={formData.company}
      companyId={formData.tracker_company_id}
      logo={formData.company_logo}
      onChange={(value) => handleChange('company_logo', value)}
      className={className}
    />
  )
}

export function JobFields({ model, quick }: FieldProps) {
  const { formData } = model
  const companyId = model.mode + '-company'

  return (
    <div className='min-w-0 flex-1'>
      <JobCombobox field='position' model={model} quick={quick} />
      <div className={cn('flex min-w-0 items-center gap-2', quick && 'mt-0.5')}>
        <div
          className={cn(
            'min-w-0',
            quick ? 'max-w-full' : 'max-w-[56%] shrink-0',
          )}
        >
          <label className='sr-only' htmlFor={companyId}>
            公司名称
          </label>
          <CompanyPicker
            id={companyId}
            required
            compact
            allowCreate={model.mode === 'add'}
            name={formData.company}
            value={formData.tracker_company_id}
            confirmed={formData.companyConfirmed}
            disabled={
              model.submitting ||
              (model.mode === 'add' && Boolean(formData.referred_from_job_id))
            }
            onChange={model.handleCompanyChange}
            feedbackPlacement='inline'
            inputClassName={cn(
              fieldStyle,
              'h-7 [&>input]:[field-sizing:content] [&>input]:w-auto [&>input]:min-w-14 [&>input]:flex-initial [&>input]:max-w-[calc(100%-28px)] [&>input]:text-[13px]!',
              quick ? '[&>input]:text-foreground/75' : '[&>input]:font-medium',
            )}
          />
        </div>
        {!quick && (
          <div className='flex min-w-0 items-center gap-1 text-muted-foreground before:mr-1 before:h-3 before:w-px before:shrink-0 before:bg-border'>
            <MapPin aria-hidden className='size-3.5 shrink-0' />
            <JobCombobox field='location' model={model} />
          </div>
        )}
      </div>
    </div>
  )
}
