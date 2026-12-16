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
    use: '从上到下依次阅读，每行都有足够的空间。适合需要详细介绍项目的求职者。',
  },
  {
    layout: 'split',
    name: '双栏简历模板',
    use: '技能和联系方式单独成栏。适合希望同时展示专业技能和工作经验的求职者。',
  },
  {
    layout: 'timeline',
    name: '时间轴简历模板',
    use: '每段经历对应一个时间点。适合有多次晋升、转岗或项目派驻经历的求职者。',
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
          <h2>哪种版式适合你？</h2>
          <a className='jump' href={examples.path + '/product-designer'}>
            产品设计师简历范例 <ArrowUpRight />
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
                  <p>将可退余额移到退款金额输入框旁，超额时显示差额。</p>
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
