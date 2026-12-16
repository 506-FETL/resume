import { featured, type Featured } from './featured'
import { templates } from './navigation'

function alt(item: Featured) {
  return item.label + '简历范例，' + item.feature
}

export function TemplateList({ items = featured }: { items?: Featured[] }) {
  return (
    <div className='papers'>
      {items.map((item) => (
        <a href={item.path} key={item.id}>
          <img
            loading='lazy'
            decoding='async'
            width='396'
            height='560'
            src={item.image + '-small.webp'}
            alt={alt(item)}
          />
          {item.label}
          <span>{item.layout}</span>
        </a>
      ))}
    </div>
  )
}

export function TemplateDetail({ item }: { item: Featured }) {
  return (
    <>
      <section className='paper-detail'>
        <div>
          <a className='choose' href={item.use}>
            使用这套模板 ↗
          </a>
          <h2>适合谁</h2>
          <p>{item.fit}</p>
          <h2>怎么填</h2>
          <p>{item.tip}</p>
          <a href={templates.path}>比较其他版式</a>
        </div>
        <figure>
          <a href={item.image + '.webp'}>
            <img
              width='794'
              height='1123'
              src={item.image + '.webp'}
              alt={alt(item)}
            />
          </a>
          <figcaption>
            {item.example === 'graduate' ? '应届生' : '前端开发'}简历示例 ·{' '}
            <a href={item.image + '.webp'}>查看原尺寸</a>
          </figcaption>
        </figure>
      </section>
      <section>
        <h2>相似模板</h2>
        <TemplateList
          items={featured.filter((entry) => item.related.includes(entry.id))}
        />
      </section>
    </>
  )
}
