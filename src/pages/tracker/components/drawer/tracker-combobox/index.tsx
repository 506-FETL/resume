import { Briefcase, MapPin } from 'lucide-react'
import { InputGroupAddon } from '@/components/ui/input-group'
import { Combobox } from '@/components/ui/combobox'

export function TrackerCombobox({
  id,
  value,
  options,
  onChange,
}: {
  id: 'position' | 'location'
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  const query = value.trim().toLocaleLowerCase()

  const shown = options.filter((option) =>
    option.toLocaleLowerCase().includes(query),
  )

  return (
    <Combobox
      input={{
        id,
        value,
        onChange: (event) => onChange(event.target.value),
      }}
      onClear={() => onChange('')}
      empty='无匹配项'
      items={shown.map((option) => ({
        value: option,
        label: option,
        selected: option === value,
        onSelect: () => onChange(option),
      }))}
    >
      <InputGroupAddon align='inline-start' aria-hidden>
        {id === 'position' ? <Briefcase /> : <MapPin />}
      </InputGroupAddon>
    </Combobox>
  )
}
