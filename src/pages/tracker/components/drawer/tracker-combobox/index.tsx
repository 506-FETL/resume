import { Briefcase, MapPin } from 'lucide-react'
import { InputGroupAddon } from '@/components/ui/input-group'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'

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
  return (
    <Combobox
      items={options}
      value={value || null}
      inputValue={value}
      onInputValueChange={onChange}
      onValueChange={(nextValue) => onChange(nextValue ?? '')}
    >
      <ComboboxInput
        id={id}
        aria-required={id === 'position' || undefined}
        placeholder={placeholder}
        showClear
      >
        <InputGroupAddon align='inline-start' aria-hidden>
          {id === 'position' ? <Briefcase /> : <MapPin />}
        </InputGroupAddon>
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>没有匹配项，可直接使用当前输入</ComboboxEmpty>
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
