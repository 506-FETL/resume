import { OptionRowsSkeleton } from '@/components/loading-skeleton'
import type { TrackerCompanyOption } from '@/modules/tracker/adapters/tracker-companies'
import { useEffect, useMemo, useState } from 'react'
import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { AnimatePresence } from 'motion/react'
import { Building2, Plus, RotateCcw } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useShallow } from 'zustand/react/shallow'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AnimatedContent } from '@/components/motion/animated-content'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from '@/components/ui/combobox'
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
  allLabel,
  disabled = false,
  inputClassName,
  feedbackPlacement = 'below',
}: {
  id: string
  value: string | null
  name?: string
  onChange: (id: string | null, name: string, confirmed: boolean) => void
  confirmed?: boolean
  allowCreate?: boolean
  allLabel?: string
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
  const anchor = useComboboxAnchor()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const query = allowCreate ? name.trim() : search
  const [limit, setLimit] = useState(30)
  const { contains } = BaseCombobox.useFilter({ multiple: true })

  const matches = useMemo(
    () =>
      query
        ? companies.filter((company) => contains(company.name, query))
        : companies,
    [companies, query, contains],
  )

  const shown = useMemo(() => matches.slice(0, limit), [matches, limit])

  const createOption = useMemo(
    () => (allowCreate && query ? { id: '', name: query } : null),
    [allowCreate, query],
  )

  const options = useMemo(
    () => (createOption ? [...shown, createOption] : shown),
    [createOption, shown],
  )

  const sameName = matches.some((company) => company.name === query)
  const more = matches.length > limit || !complete

  const nextPage = () => {
    if (more && shown.length === limit) setLimit(limit + 30)
  }

  const selected = useMemo(() => {
    if (!value) return confirmed ? createOption : null

    return (
      companies.find((company) => company.id === value) ?? {
        id: value,
        name: name || boundName || '',
      }
    )
  }, [value, companies, name, boundName, confirmed, createOption])

  const duplicates = useMemo(() => {
    const names = new Set<string>()
    const repeated = new Set<string>()

    for (const company of companies) {
      if (names.has(company.name)) repeated.add(company.name)

      names.add(company.name)
    }

    if (nextName && names.has(nextName)) repeated.add(nextName)

    return repeated
  }, [companies, nextName])

  const sameNames = useMemo(
    () =>
      shown
        .filter((company) => duplicates.has(company.name))
        .map((company) => company.id),
    [shown, duplicates],
  )

  useEffect(() => {
    if (open) loadHints(sameNames)
  }, [open, sameNames, loadHints])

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
        items={options}
        filteredItems={options}
        inputValue={allowCreate ? name : undefined}
        onOpenChange={(next) => {
          setOpen(next)

          if (!next) {
            setSearch('')
            setLimit(30)
          }
        }}
        onInputValueChange={(input, details) => {
          if (
            details.reason === 'input-change' ||
            details.reason === 'clear-press'
          ) {
            if (allowCreate) onChange(null, input, false)
            else setSearch(input)

            setLimit(30)
          }
        }}
        onItemHighlighted={(_, details) => {
          if (details.index === shown.length - 1) nextPage()
        }}
        value={selected}
        itemToStringLabel={(company: TrackerCompanyOption) => company.name}
        itemToStringValue={(company: TrackerCompanyOption) => company.id}
        isItemEqualToValue={(
          left: TrackerCompanyOption,
          right: TrackerCompanyOption,
        ) => left.id === right.id}
        onValueChange={(company) => {
          if (company) onChange(company.id || null, company.name, true)
          else if (!allowCreate) onChange(null, '', false)
        }}
        disabled={disabled}
      >
        <div ref={anchor}>
          <ComboboxInput
            id={id}
            className={inputClassName}
            placeholder={
              inlineFeedback && companiesError && !companiesLoading
                ? '公司加载失败'
                : (allLabel ??
                  (allowCreate
                    ? '输入公司名称，选择或新建'
                    : '搜索并选择已有公司'))
            }
            showClear={Boolean(allLabel) || allowCreate}
            disabled={disabled}
            aria-busy={
              open && (companiesLoading || (!initialized && !companiesError))
            }
            aria-invalid={inlineFeedback && Boolean(companiesError)}
            aria-describedby={`${id}-status`}
          >
            <InputGroupAddon align='inline-start' aria-hidden>
              <Building2 />
            </InputGroupAddon>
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
          </ComboboxInput>
        </div>
        <ComboboxContent
          anchor={anchor}
          className='min-w-(--anchor-width)'
          style={{
            animationDuration: `${reduce ? 0 : DURATION.base}s`,
            animationTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
          }}
        >
          <ComboboxEmpty>
            {companiesLoading ? (
              <OptionRowsSkeleton label='正在加载公司' />
            ) : companiesError ? (
              '公司加载失败，请重试'
            ) : allowCreate && !query ? (
              '输入名称可新建公司'
            ) : (
              '没有匹配的公司'
            )}
          </ComboboxEmpty>
          <ComboboxList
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
            {(company: TrackerCompanyOption) => (
              <ComboboxItem key={company.id} value={company}>
                {company.id ? (
                  <span className='flex min-w-0 flex-col gap-0.5'>
                    <span className='truncate'>{company.name}</span>
                    {duplicates.has(company.name) && (
                      <span className='flex gap-1 text-xs text-muted-foreground'>
                        <span className='truncate'>
                          {hints[company.id] ??
                            (hints[company.id] === null
                              ? '暂无职位'
                              : '公司编号')}
                        </span>
                        <span className='shrink-0'>
                          · {company.id.slice(0, 6)}
                        </span>
                      </span>
                    )}
                  </span>
                ) : (
                  <>
                    <Plus aria-hidden className='shrink-0' />
                    <span className='min-w-0 wrap-anywhere'>
                      {sameName ? '新建同名公司' : '新建公司'}“{company.name}”
                    </span>
                  </>
                )}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <span
        id={`${id}-status`}
        role='status'
        className={
          allowCreate ? 'text-xs text-muted-foreground empty:hidden' : 'sr-only'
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
