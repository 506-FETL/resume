import { useFormContext, useWatch } from 'react-hook-form'

export interface EntryListProps {
  ids: string[]
  nameFields: [string, string, string]
  title: string
}

export function useEntryLabels({ ids, nameFields, title }: EntryListProps) {
  const { control } = useFormContext()

  const values = useWatch({
    control,
    name: ids.flatMap((_, i) =>
      [...nameFields, 'hidden'].map((key) => 'items.' + i + '.' + key),
    ),
  })

  const names = ids.map((_, i) => values[i * 4]?.trim() || '未命名' + title)

  return ids.map((id, i) => {
    const name = names[i]
    const duplicate = names.indexOf(name) !== names.lastIndexOf(name)
    const [, role, dates, hidden] = values.slice(i * 4, i * 4 + 4)

    const detail = [role, dates?.filter(Boolean).join(' – ')]
      .filter(Boolean)
      .join(' · ')

    const label = [
      hidden && '已隐藏',
      name,
      duplicate && detail,
      (duplicate || !values[i * 4]?.trim()) && '#' + (i + 1),
    ]
      .filter(Boolean)
      .join(' · ')

    return { id, name, detail, hidden, duplicate, label }
  })
}
