import {
  ArrowRight,
  ArrowUpRight,
  Expand,
  MoveUpRight,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { featured, type Featured } from './featured'
import { templates } from './navigation'
import { observation } from './pdf-observations'
import { samples } from './samples'
import { CoverPaperclip } from '../home/components/cover-marks'

function alt(item: Featured) {
  return item.label + '预览，' + item.feature
}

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
              alt={alt(item)}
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

export function TemplateDetail({ item }: { item: Featured }) {
  const result = observation(item)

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
        </div>
        <figure>
          <button
            type='button'
            className='zoom'
            popoverTarget='paper-viewer'
            aria-haspopup='dialog'
            aria-label={'放大' + item.label}
          >
            <img
              style={{ viewTransitionName: 'paper-' + item.id }}
              width='794'
              height='1123'
              src={item.image + '.webp'}
              alt={alt(item)}
              fetchPriority='high'
            />
            <CoverPaperclip />
          </button>
          <figcaption>
            <button
              type='button'
              popoverTarget='paper-viewer'
              aria-haspopup='dialog'
            >
              <Expand size={16} />
              查看大图
            </button>
          </figcaption>
        </figure>
      </section>
      <dialog
        id='paper-viewer'
        className='paper-viewer'
        popover='auto'
        aria-labelledby='viewer-title'
        aria-describedby='viewer-description'
      >
        <div className='viewer-bar'>
          <h2 id='viewer-title'>
            {item.label}
            <span className='viewer-sr'>大图</span>
          </h2>
          <p id='viewer-description' className='viewer-sr'>
            {item.feature}
          </p>
          <button
            type='button'
            className='viewer-scale'
            aria-label='放大'
            hidden
          >
            <ZoomIn size={21} />
            <ZoomOut size={21} />
          </button>
          <button
            type='button'
            className='viewer-close'
            aria-label='关闭大图'
            popoverTarget='paper-viewer'
            popoverTargetAction='hide'
          >
            <X size={23} />
          </button>
        </div>
        <div
          className='viewer-scroll'
          tabIndex={0}
          role='region'
          aria-label='简历纸张'
        >
          <img
            width='794'
            height='1123'
            alt={alt(item)}
            src={item.image + '.webp'}
            fetchPriority='high'
          />
        </div>
      </dialog>
      <section className='print-note'>
        <h2>导出 PDF 后</h2>
        <p>
          {result.detail ??
            `用同一份应届生简历试排，共 ${result.pages} 页，长邮箱占 ${result.lines} 行。${result.finding}`}
        </p>
        <a className='jump' href='/resume-writing/pdf'>
          比较十套模板的分页和复制顺序 <ArrowRight />
        </a>
      </section>
      {related.length > 0 && (
        <section className='pairings'>
          <h2>简历范例</h2>
          {related.map((sample) => (
            <a className='jump' href={sample.path} key={sample.slug}>
              {sample.shortLabel}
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
