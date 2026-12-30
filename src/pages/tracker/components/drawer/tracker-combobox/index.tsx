import { Briefcase, MapPin } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { InputGroupAddon } from '@/components/ui/input-group'
import { Combobox } from '@/components/ui/combobox'

export function TrackerCombobox({
  id,
  value,
  options,
  placeholder,
  compact,
  onChange,
}: {
  id: 'position' | 'location'
  value: string
  options: string[]
  placeholder: string
  compact?: { id: string; className: string; disabled: boolean }
  onChange: (value: string) => void
}) {
  const reduce = useReducedMotion()
  const query = value.trim().toLocaleLowerCase()

  const shown = options.filter((option) =>
    option.toLocaleLowerCase().includes(query),
  )

  return (
    <Combobox
      input={{
        id: compact?.id ?? id,
        disabled: compact?.disabled,
        'aria-label': compact ? placeholder : undefined,
        'aria-required': id === 'position' || undefined,
        placeholder,
        value,
        onChange: (event) => onChange(event.target.value),
      }}
      className={compact?.className}
      contentStyle={
        compact
          ? {
              width: 'max(13rem, var(--radix-popover-trigger-width))',
              animationDuration: (reduce ? 0 : DURATION.fast) + 's',
            }
          : undefined
      }
      onClear={compact ? undefined : () => onChange('')}
      empty={compact ? null : '没有匹配项，可直接使用当前输入'}
      items={shown.map((option) => ({
        value: option,
        label: option,
        selected: option === value,
        onSelect: () => onChange(option),
      }))}
    >
      {!compact && (
        <InputGroupAddon align='inline-start' aria-hidden>
          {id === 'position' ? <Briefcase /> : <MapPin />}
        </InputGroupAddon>
      )}
    </Combobox>
  )
}
