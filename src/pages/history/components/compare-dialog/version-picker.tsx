import type { ComparisonChoice } from './use-comparison'
import { FilePenLine, History } from 'lucide-react'
import { useMemo } from 'react'
import { useStore } from 'zustand'
import { versionName, type versionOptions } from './version-options'
import useUserStore from '@/store/user'
import { formatDate } from '@/utils/date'
import useHistoryStore from '../../store'
import HistoryOptionPicker from '../shared/option-picker'

function label(option: ComparisonChoice) {
  return option === 'current'
    ? '当前内容'
    : `${versionName(option)} · ${formatDate(option.created_at, 'YYYY-MM-DD')}`
}

function itemId(option: ComparisonChoice) {
  return option === 'current' ? option : String(option.id)
}

export default function VersionPicker({
  value,
  onChange,
  ariaLabel,
  pages,
}: {
  value?: ComparisonChoice
  onChange: (next: ComparisonChoice) => void
  ariaLabel: string
  pages: ReturnType<typeof versionOptions>
}) {
  const owner = useUserStore((s) => s.currentUser?.id)
  const versions = useHistoryStore((s) => s.versions)
  const total = useHistoryStore((s) => s.versionTotal)
  const hasCurrent = useHistoryStore((s) => Boolean(s.currentResume))
  const result = useStore(pages)
  const local = versions.length === total

  const ordered = useMemo(
    () =>
      local ? [...versions].sort((a, b) => b.version_no - a.version_no) : [],
    [local, versions],
  )

  const data = local
    ? {
        items: ordered,
        ready: true,
        loading: false,
        error: null,
        hasMore: false,
      }
    : result

  const options: ComparisonChoice[] = [
    ...(hasCurrent ? (['current'] as const) : []),
    ...data.items,
  ]

  function choose(id: string) {
    const option = options.find((row) => itemId(row) === id)

    if (option) onChange(option)
  }

  const Icon = value === 'current' ? FilePenLine : History

  return (
    <HistoryOptionPicker
      label={ariaLabel}
      triggerClassName='h-10 gap-1 px-2.5 text-sm font-medium sm:px-3'
      emptyLabel='没有历史版本'
      value={value ? itemId(value) : null}
      trigger={
        value ? (
          <>
            <Icon
              aria-hidden
              className='size-4 shrink-0 text-muted-foreground max-[365px]:hidden'
            />
            <span className='truncate'>{versionName(value)}</span>
            {value !== 'current' && (
              <span className='hidden text-xs font-normal text-muted-foreground tabular-nums sm:inline'>
                {formatDate(value.created_at, 'YYYY-MM-DD')}
              </span>
            )}
          </>
        ) : (
          '选择版本'
        )
      }
      data={{ ...data, items: options }}
      itemId={itemId}
      itemLabel={label}
      onOpen={() => {
        if (!local && owner) result.load(owner, 'open')
      }}
      onMore={() => {
        if (!local && owner) result.load(owner, 'more')
      }}
      onChange={choose}
    />
  )
}
