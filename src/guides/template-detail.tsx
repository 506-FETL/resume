import { ArrowRight, ArrowUpRight, Expand, MoveUpRight } from 'lucide-react'
import { featured, type Featured } from './featured'
import { templates } from './navigation'
import { samples } from './samples'
import { CoverPaperclip } from '../home/components/cover-marks'

function alt(item: Featured) {
  return item.label + '简历范例，' + item.feature
}

export function TemplateList({ items = featured }: { items?: Featured[] }) {
  return (
    <div className='papers'>
      {items.map((item, i) => (
        <a
          href={item.path}
          key={item.id}
          data-layout={item.layout.slice(0, 2)}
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
              decoding='async'
              width='396'
              height='560'
              src={item.image + '-small.webp'}
              alt={alt(item)}
            />
            <span className='inspect'>
              查看模板 <ArrowRight size={17} />
            </span>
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

export function TemplateDetail({ item }: { item: Featured }) {
  const related = samples
    .filter((sample) => sample.templateId === item.id)
    .slice(0, 3)

  return (
    <>
      <section className='paper-detail' data-style={item.id}>
        <div className='spec'>
          <h1>{item.label}</h1>
          <p className='layout-key'>{item.layout}</p>
          <p>{item.fit}</p>
          <a className='choose primary' href={item.use}>
            使用模板 <ArrowUpRight />
          </a>
          <div className='fit'>
            <h2>排版建议</h2>
            <p>{item.tip}</p>
          </div>
        </div>
        <figure>
          <a href={item.image + '.webp'} className='zoom'>
            <img
              style={{ viewTransitionName: 'paper-' + item.id }}
              width='794'
              height='1123'
              src={item.image + '.webp'}
              alt={alt(item)}
              fetchPriority='high'
            />
            <CoverPaperclip />
          </a>
          <figcaption>
            {item.example === 'graduate' ? '应届生' : '前端开发'}简历示例
            <a href={item.image + '.webp'}>
              <Expand size={16} />
              查看大图
            </a>
          </figcaption>
        </figure>
      </section>
      {related.length > 0 && (
        <section className='pairings'>
          <h2>岗位范例</h2>
          {related.map((sample) => (
            <a className='jump' href={sample.path} key={sample.slug}>
              {sample.label}
              <ArrowUpRight />
            </a>
          ))}
        </section>
      )}
      <section className='neighbors'>
        <div className='line-title'>
          <h2>相似模板</h2>
          <a href={templates.path} className='jump'>
            全部模板 <ArrowRight />
          </a>
        </div>
        <TemplateList
          items={featured.filter((entry) => item.related.includes(entry.id))}
        />
      </section>
    </>
  )
}
