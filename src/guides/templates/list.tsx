import { ArrowRight, MoveUpRight } from 'lucide-react'
import { featured, templateAlt, type Featured } from '../catalog/featured'

export function TemplateList({ items = featured }: { items?: Featured[] }) {
  return (
    <div className='papers'>
      {items.map((item, i) => (
        <a
          href={item.path}
          key={item.id}
          data-layout={item.column}
          data-timeline={item.timeline}
          data-style={item.id}
        >
          <div className='mount'>
            <img
              style={
                items === featured
                  ? { viewTransitionName: 'paper-' + item.id }
                  : undefined
              }
              loading={items === featured && i < 3 ? 'eager' : 'lazy'}
              fetchPriority={items === featured && i === 0 ? 'high' : undefined}
              decoding='async'
              width='396'
              height='560'
              src={item.image + '-small.webp'}
              alt={templateAlt(item)}
            />
            {items !== featured && (
              <span className='inspect'>
                查看模板 <ArrowRight size={17} />
              </span>
            )}
          </div>
          <div className='caption'>
            <div>
              <h3>{item.label}</h3>
              <p>{item.layout}</p>
            </div>
            <MoveUpRight size={22} />
          </div>
        </a>
      ))}
    </div>
  )
}
