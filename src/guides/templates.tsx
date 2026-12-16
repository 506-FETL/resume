import { examples } from './navigation'
import { TemplateList } from './template-detail'
import {
  ArrowDown,
  ArrowUpRight,
  Columns2,
  PanelTop,
  ListTree,
  LayoutGrid,
} from 'lucide-react'
import { featured } from './featured'
import { Scribble } from './stationery'
import { CoverPaperclip } from '../home/components/cover-marks'

const formats = [
  {
    layout: 'single',
    name: '单栏简历模板',
    use: '项目写得长，单栏能用满一行。导出时留意标题和第一行正文有没有分到两页。',
  },
  {
    layout: 'split',
    name: '双栏简历模板',
    use: '左边放作品集和技能，右边写项目。试着复制 PDF 正文，看看两栏的文字会不会混在一起。',
  },
  {
    layout: 'timeline',
    name: '时间轴简历模板',
    use: '适合展示晋升和转岗。同期做了几个项目，放在同一职位下就好。',
  },
]

const views = [
  { label: '全部', id: 'all', icon: LayoutGrid },
  { label: '单栏', id: 'single', icon: PanelTop },
  { label: '双栏', id: 'double', icon: Columns2 },
  { label: '时间轴', id: 'time', icon: ListTree },
]

function Fan() {
  return (
    <div className='fan' aria-hidden>
      {['nature-green', 'navy-sidebar', 'classic-ribbon'].map((id) => {
        const item = featured.find((template) => template.id === id)!

        return (
          <img
            key={id}
            src={item.image + '-small.webp'}
            alt=''
            width='396'
            height='560'
          />
        )
      })}
      <CoverPaperclip />
    </div>
  )
}

export function TemplateGuide() {
  return (
    <>
      <section className='cover catalog'>
        <div>
          <h1>
            简历<Scribble>模板</Scribble>
          </h1>
          <a className='primary' href='/template'>
            打开模板库 <ArrowUpRight />
          </a>
          <a className='jump' href='#compare'>
            比较版式 <ArrowDown />
          </a>
        </div>
        <Fan />
      </section>
      <section className='showroom' aria-label='浏览模板'>
        {views.map(({ id }) => (
          <span
            className='filter-target'
            aria-hidden
            key={id}
            id={'layout-' + id}
          />
        ))}
        <nav className='view-strip' aria-label='按版式筛选'>
          {views.map(({ label, id, icon: Icon }) => (
            <a key={id} href={'#layout-' + id}>
              <Icon size={17} />
              {label}
            </a>
          ))}
        </nav>
        <TemplateList />
      </section>
      <section id='compare'>
        <div className='line-title'>
          <h2>三种版式对照</h2>
          <a className='jump' href={examples.path + '/product-designer'}>
            陈禾的完整简历 <ArrowUpRight />
          </a>
        </div>
        <div className='formats'>
          {formats.map((format) => (
            <article key={format.layout}>
              <div className={'sheet ' + format.layout}>
                <div className='person'>
                  <b>陈禾</b>
                  <span>产品设计师</span>
                  <small>Figma · 交互原型</small>
                </div>
                <div className='excerpt'>
                  <small>2025.03 — 05</small>
                  <b>退款申请页改版</b>
                  <p>将可退余额放在申请金额旁，在输入框下显示超出的金额。</p>
                </div>
              </div>
              <h3>{format.name}</h3>
              <p>{format.use}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
