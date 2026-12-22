import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { featured } from '../catalog/featured'
import { examples } from '../navigation'
import { Scribble } from '../layout/stationery'
import { TemplateList } from './list'

const formats = [
  {
    layout: 'single',
    template: 'default',
    name: '单栏简历模板',
    use: '项目细节较多时，整行都能用来写清自己的分工。',
  },
  {
    layout: 'split',
    template: 'navy-sidebar',
    name: '双栏简历模板',
    use: '技能和联系方式放在侧栏，项目和工作经历各自成段。',
  },
  {
    layout: 'timeline',
    template: 'teal-timeline',
    name: '时间轴简历模板',
    use: '日期都在一条线上，方便看出转岗、晋升或项目的先后顺序。',
  },
]

const views = [
  {
    label: '全部',
    id: 'all',
    count: featured.length,
    sketch: (
      <>
        <path fill='#a9c8f8' d='m6 14 30-9 11 39-31 8Z' />
        <path fill='#ffda61' d='m22 5 32 9-10 40-33-8Z' />
        <path d='m13 11 31 1-1 44-32-1Z' fill='#fffefa' />
        <path d='m19 20 12 .5' stroke='#214ebd' strokeWidth='4' />
        <path d='m18 29 17 1m-17 6 17 1m-17 6 11 1' />
      </>
    ),
  },
  {
    label: '单栏',
    id: 'single',
    count: featured.filter((item) => item.column === 'single').length,
    sketch: (
      <g transform='rotate(-4 29 31)'>
        <path fill='#fffefa' d='M12 6h35l-1 48H12Z' />
        <path d='M21 15h15' stroke='#204ec0' strokeWidth='4' />
        <path d='M18 25h21m-21 7h17m-17 7h21m-21 7h11' />
      </g>
    ),
  },
  {
    label: '双栏',
    id: 'double',
    count: featured.filter((item) => item.column === 'double').length,
    sketch: (
      <g transform='rotate(4 29 31)'>
        <path fill='#fffefa' d='M12 6h35l-1 48H12Z' />
        <path fill='#b2cbfa' d='M12 6h11v48H12Z' />
        <path d='M29 17h10m-10 7h7m-7 10h10m-10 7h7' />
      </g>
    ),
  },
  {
    label: '时间轴',
    id: 'time',
    count: featured.filter((item) => item.timeline).length,
    sketch: (
      <g transform='rotate(-2 29 31)'>
        <path fill='#fffefa' d='M12 6h35l-1 48H12Z' />
        <path d='M20 15v30M28 17h12m-12 6h8m-8 9h12m-12 6h9m-9 8h10' />
        <path stroke='#204ec0' strokeWidth='5' d='M20 16v1m0 13v1m0 13v1' />
      </g>
    ),
  },
]

export function TemplateGuide() {
  return (
    <>
      <section className='gallery' aria-label='浏览模板'>
        {views.map(({ id }) => (
          <span
            className='filter-target'
            aria-hidden
            key={id}
            id={'layout-' + id}
          />
        ))}
        <div className='catalog-index'>
          <h1>
            简历<Scribble>模板</Scribble>
          </h1>
          <nav className='filters' aria-label='按版式筛选'>
            {views.map(({ label, id, sketch, count }) => (
              <a className='ink' href={'#layout-' + id} key={id}>
                <svg
                  viewBox='0 0 58 62'
                  fill='none'
                  stroke='var(--ink)'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  strokeWidth='2.5'
                  aria-hidden
                >
                  {sketch}
                </svg>
                <b>{label}</b>
                <em>{count}</em>
              </a>
            ))}
          </nav>
          <a className='jump' href='#compare'>
            比较版式 <ArrowDown />
          </a>
          <a className='primary' href='/template'>
            打开模板库 <ArrowUpRight />
          </a>
        </div>
        <TemplateList />
      </section>
      <section id='compare'>
        <div className='line-title'>
          <h2>同一段经历，三种排法</h2>
          <a className='jump' href={examples.path + '/product-designer'}>
            产品设计师简历范例 <ArrowUpRight />
          </a>
        </div>
        <div className='formats'>
          {formats.map((format) => (
            <a
              key={format.layout}
              href={featured.find((item) => item.id === format.template)!.path}
            >
              <div className={'sheet ' + format.layout}>
                <div className='person'>
                  <b>陈禾</b>
                  <span>产品设计师</span>
                  <small>Figma · 交互原型</small>
                </div>
                <div className='excerpt'>
                  <small>2025.03 — 05</small>
                  <b>退款申请页改版</b>
                  <p>将可退余额移到退款金额输入框旁，超额时显示差额。</p>
                </div>
              </div>
              <h3>
                {format.name} <ArrowUpRight />
              </h3>
              <p>{format.use}</p>
            </a>
          ))}
        </div>
      </section>
    </>
  )
}
