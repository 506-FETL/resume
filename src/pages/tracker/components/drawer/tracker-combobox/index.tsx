import { Briefcase, MapPin } from 'lucide-react'
import { InputGroupAddon } from '@/components/ui/input-group'
import { Combobox } from '@/components/ui/combobox'

export function TrackerCombobox({
  id,
  value,
  options,
  placeholder,
  onChange,
}: {
  id: 'position' | 'location'
  value: string
  options: string[]
  placeholder: string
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
        placeholder,
        value,
        onChange: (event) => onChange(event.target.value),
      }}
      onClear={() => onChange('')}
      empty='没有匹配项，可直接使用当前输入'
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
