import { ArrowUpRight } from 'lucide-react'
import type { Sample } from '../catalog/samples/catalog'

export function SampleLinks({
  items,
  directory = false,
}: {
  items: Sample[]
  directory?: boolean
}) {
  return (
    <ul className='jobs'>
      {items.map((item) => (
        <li
          key={item.slug}
          data-slug={directory ? item.slug : undefined}
          data-terms={
            directory
              ? [
                  item.group,
                  item.role,
                  item.label,
                  item.skills,
                  item.project,
                ].join(' ')
              : undefined
          }
        >
          <a href={item.path} aria-label={item.label}>
            <b>{item.shortLabel}</b>
            <span>{item.project}</span>
            <ArrowUpRight size={19} />
          </a>
        </li>
      ))}
    </ul>
  )
}
