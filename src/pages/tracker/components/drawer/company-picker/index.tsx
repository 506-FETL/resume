import { useDuplicates } from './use-duplicates'
import { OptionRowsSkeleton } from '@/components/loading-skeleton'
import { CompanyLabel } from './brand-options'
import { type CompanyChoice, useBrandOptions } from './use-brand-options'
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Building2, RotateCcw } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useShallow } from 'zustand/react/shallow'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AnimatedContent } from '@/components/motion/animated-content'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { InputGroupAddon, InputGroupButton } from '@/components/ui/input-group'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { Spinner } from '@/components/ui/spinner'
import { DURATION, EASE } from '@/lib/motion'
import useTrackerStore from '../../../store'

export function CompanyPicker({
  id,
  value,
  name = '',
  onChange,
  allowCreate = false,
  confirmed = false,
  compact = false,
  allLabel,
  required,
  disabled = false,
  inputClassName,
  feedbackPlacement = 'below',
}: {
  id: string
  value: string | null
  name?: string
  onChange: (
    id: string | null,
    name: string,
    confirmed: boolean,
    logo?: string | null,
  ) => void
  compact?: boolean
  confirmed?: boolean
  allowCreate?: boolean
  allLabel?: string
  required?: boolean
  disabled?: boolean
  inputClassName?: string
  feedbackPlacement?: 'below' | 'inline'
}) {
  const {
    companies,
    companiesLoading,
    companiesError,
    loadCompanies,
    complete,
    initialized,
    boundName,
    nextName,
    hints,
    loadHints,
  } = useTrackerStore(
    useShallow((state) => ({
      companies: state.companies,
      companiesLoading: state.companiesLoading,
      companiesError: state.companiesError,
      loadCompanies: state.loadCompanies,
      initialized: state.companiesInitialized,
      complete: state.companyOptionsComplete,
      nextName: state.companyNextName,
      hints: state.companyHints,
      loadHints: state.loadCompanyHints,
      boundName: value
        ? state.jobs.find((job) => job.tracker_company_id === value)?.company
        : '',
    })),
  )

  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState<string | null>(null)
  const query = allowCreate ? name.trim() : (search ?? '')
  const [limit, setLimit] = useState(30)

  const matches = useMemo(
    () =>
      query
        ? companies.filter((company) =>
            company.name
              .toLocaleLowerCase()
              .includes(query.toLocaleLowerCase()),
          )
        : companies,
    [companies, query],
  )

  const shown = useMemo(() => matches.slice(0, limit), [matches, limit])

  const createOption = useMemo(
    () => (allowCreate && query ? { id: '', name: query } : null),
    [allowCreate, query],
  )

  const brands = useBrandOptions(query, open && allowCreate, id)

  const options = useMemo<CompanyChoice[]>(
    () => (createOption ? [...shown, ...brands.options, createOption] : shown),
    [createOption, shown, brands.options],
  )

  const sameName = matches.some((company) => company.name === query)
  const more = matches.length > limit || !complete

  const nextPage = () => {
    if (more && shown.length === limit) setLimit(limit + 30)
  }

  const selectedName =
    companies.find((company) => company.id === value)?.name ??
    (name || boundName || '')

  const duplicates = useDuplicates(companies, shown, nextName, open, loadHints)
  const inlineFeedback = feedbackPlacement === 'inline'
  const showLoading = useDelayedBusy(companiesLoading)

  const feedbackState = showLoading
    ? 'loading'
    : companiesError
      ? 'error'
      : 'ready'

  useEffect(() => {
    if (
      open &&
      !complete &&
      !companiesLoading &&
      !companiesError &&
      matches.length < limit
    )
      loadCompanies()
  }, [
    open,
    complete,
    companiesLoading,
    companiesError,
    matches.length,
    limit,
    loadCompanies,
  ])

  return (
    <div className='flex min-w-0 flex-col gap-2'>
      <Combobox
        input={{
          id,
          disabled,
          placeholder:
            inlineFeedback && companiesError && !companiesLoading
              ? '公司加载失败'
              : (allLabel ??
                (compact
                  ? allowCreate
                    ? '公司名称'
                    : '选择公司'
                  : allowCreate
                    ? '选择已有公司或新建'
                    : '搜索并选择已有公司')),
          value: allowCreate ? name : (search ?? selectedName),
          onKeyDownCapture: brands.focusSearch,
          onChange: (event) => {
            const input = event.target.value

            if (allowCreate) onChange(null, input, false)
            else setSearch(input)

            setLimit(30)
          },
          'aria-required': required,
          'aria-busy':
            open && (companiesLoading || (!initialized && !companiesError)),
          'aria-invalid': inlineFeedback && Boolean(companiesError),
          'aria-describedby': id + '-status',
        }}
        className={inputClassName}
        onClear={
          allLabel || (allowCreate && !compact)
            ? () => {
                setSearch(null)
                setLimit(30)
                onChange(null, '', false)
              }
            : undefined
        }
        onOpenChange={(next) => {
          setOpen(next)

          if (!next) {
            setSearch(null)
            setLimit(30)
          }
        }}
        onHighlight={(key) => {
          if (key === shown.at(-1)?.id) nextPage()
        }}
        items={options.map((company) => ({
          value: company.id || 'create',
          selected: company.id ? company.id === value : confirmed && !value,
          onSelect: () =>
            onChange(
              company.domain ? null : company.id || null,
              company.name,
              true,
              company.logo,
            ),
          label: (
            <CompanyLabel
              company={company}
              sameName={sameName}
              hints={hints}
              duplicates={duplicates}
            />
          ),
        }))}
        footer={brands.search}
        empty={
          companiesLoading ? (
            <OptionRowsSkeleton label='正在加载公司' />
          ) : companiesError ? (
            '公司加载失败，请重试'
          ) : allowCreate && !query ? (
            '输入名称可新建公司'
          ) : (
            '没有匹配的公司'
          )
        }
        contentStyle={{
          width: 'max(280px, var(--radix-popover-trigger-width))',
          animationDuration: `${reduce ? 0 : DURATION.base}s`,
          animationTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
        }}
        onScroll={(event) => {
          const list = event.currentTarget

          if (
            more &&
            !companiesError &&
            list.scrollTop + list.clientHeight >= list.scrollHeight - 24
          )
            nextPage()
        }}
      >
        {!compact && (
          <InputGroupAddon align='inline-start' aria-hidden>
            <Building2 />
          </InputGroupAddon>
        )}
        {(!compact || showLoading || companiesError) && (
          <InputGroupAddon
            align='inline-end'
            className='order-none w-6 shrink-0 justify-center p-0'
          >
            <AnimatedContent
              animationKey={feedbackState}
              className='flex size-6 items-center justify-center'
            >
              {showLoading ? (
                <Spinner aria-hidden className='size-3.5' />
              ) : companiesError && inlineFeedback ? (
                <InputGroupButton
                  size='icon-xs'
                  aria-label='重新加载公司'
                  className='text-destructive hover:text-destructive'
                  disabled={disabled}
                  onClick={() => {
                    document.getElementById(id)?.focus()
                    loadCompanies()
                  }}
                >
                  <RotateCcw className='size-3.5' aria-hidden />
                </InputGroupButton>
              ) : null}
            </AnimatedContent>
          </InputGroupAddon>
        )}
      </Combobox>
      <span
        id={`${id}-status`}
        role='status'
        className={
          allowCreate && !compact
            ? 'text-xs text-muted-foreground empty:hidden'
            : 'sr-only'
        }
      >
        {companiesLoading
          ? '正在搜索公司…'
          : companiesError && !allowCreate
            ? `公司加载失败：${companiesError}，请重试`
            : allowCreate && query
              ? value
                ? `已选中公司${duplicates.has(query) ? ` · ${hints[value] ?? '公司编号'} · ${value.slice(0, 6)}` : ''}`
                : confirmed
                  ? '将新建独立公司'
                  : '请选择已有公司或新建公司'
              : ''}
      </span>
      <AnimatePresence initial={false}>
        {!inlineFeedback && companiesError && (
          <PresenceDiv
            key='error'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : DURATION.fast }}
          >
            <Alert variant='destructive'>
              <AlertDescription className='flex flex-wrap items-center gap-2'>
                <span>{companiesError}</span>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => {
                    document.getElementById(id)?.focus()
                    loadCompanies()
                  }}
                >
                  重试
                </Button>
              </AlertDescription>
            </Alert>
          </PresenceDiv>
        )}
      </AnimatePresence>
    </div>
  )
}
