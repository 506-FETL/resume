import { ArrowRight, ArrowUpRight, PenLine } from 'lucide-react'
import { SampleLinks } from './examples'
import { samples, type Sample } from './samples'
import { examples } from './navigation'
import { Pencil } from './stationery'

function Highlight({ item, proof = false }: { item: Sample; proof?: boolean }) {
  const line = proof ? item.evidence : item.focus
  const mark = proof ? item.proofMark : item.mark
  const [start, end] = line.split(mark)

  if (end === undefined) throw new Error('找不到批注原句 ' + item.slug)

  return (
    <>
      {start}
      <a
        className='annotation'
        href={proof ? '#interview' : '#notes'}
        aria-label={mark + (proof ? '，查看面试准备' : '，查看修改理由')}
      >
        <mark>{mark}</mark>
      </a>
      {end}
    </>
  )
}

function ResumePaper({ item }: { item: Sample }) {
  const campus = ['marketing-intern', 'new-graduate'].includes(item.slug)

  const education = (
    <section>
      <h3>教育背景</h3>
      <p>{item.education}</p>
    </section>
  )

  return (
    <article className='paper cv' id='resume' data-field={item.group}>
      <header>
        <div>
          <h2>{item.name}</h2>
          <p>{item.role}</p>
        </div>
        <span>{item.email}</span>
      </header>
      <p>{item.intro}</p>
      {campus && education}
      <section className='project' id='project'>
        <h3>项目经历</h3>
        <div className='period'>
          <b>{item.project}</b>
          <span>{item.projectDate}</span>
        </div>
        <p>
          <Highlight item={item} />
        </p>
        <p id='evidence'>
          <Highlight item={item} proof />
        </p>
      </section>
      <section>
        <h3>{campus ? '校园经历' : '工作经历'}</h3>
        <div className='period'>
          <b>{item.experience}</b>
          <span>{item.period}</span>
        </div>
        <p>{item.duties}</p>
      </section>
      {!campus && education}
      <section>
        <h3>相关技能</h3>
        <p>{item.skills}</p>
      </section>
    </article>
  )
}

function Notes({ item }: { item: Sample }) {
  return (
    <aside className='notes' id='notes'>
      <section className='revision'>
        <Pencil />
        <h2>{item.note}</h2>
        <del>{item.before}</del>
        <a
          href='#project'
          className='extract'
          aria-label={'回到项目原文，' + item.mark}
        >
          <mark>{item.mark}</mark>
          <ArrowRight size={18} />
        </a>
        <h3>为什么这样改</h3>
        <p>{item.reason}</p>
      </section>
      <div className='fieldwork'>
        <h3>
          <PenLine size={19} /> 写作建议
        </h3>
        <p>{item.check}</p>
        <a href={item.article.path} className='jump'>
          {item.article.label}
          <ArrowRight />
        </a>
        <section id='interview'>
          <h3>面试准备</h3>
          <a
            className='extract'
            href='#evidence'
            aria-label={'回到项目原文，' + item.proofMark}
          >
            <mark>{item.proofMark}</mark>
            <ArrowRight size={18} />
          </a>
          <p>{item.proof}</p>
        </section>
      </div>
      <div className='recommendation'>
        <img
          width='396'
          height='560'
          loading='lazy'
          src={item.template.image + '-small.webp'}
          alt={item.template.feature}
        />
        <div>
          <h3>
            <a href={item.template.path}>
              {item.template.label}
              <ArrowUpRight size={17} />
            </a>
          </h3>
          <p>{item.fit}</p>
          <a href={item.use} className='jump'>
            使用模板 <ArrowUpRight />
          </a>
        </div>
      </div>
    </aside>
  )
}

export function ResumeExample({ item }: { item: Sample }) {
  return (
    <>
      <header className='case-heading'>
        <div>
          <h1>{item.label}</h1>
          <p>{item.lead}</p>
        </div>
        <a className='primary' href='/resume'>
          开始写简历 <ArrowUpRight />
        </a>
      </header>
      <nav className='case-tabs' aria-label='范例内容'>
        <a href='#resume'>简历全文</a>
        <a href='#notes'>改写批注</a>
        <span>虚构范例</span>
      </nav>
      <div className='study'>
        <ResumePaper item={item} />
        <Notes item={item} />
      </div>
      <section className='related'>
        <div className='line-title'>
          <h2>更多{item.group}范例</h2>
          <a href={examples.path} className='jump'>
            全部岗位 <ArrowRight />
          </a>
        </div>
        <SampleLinks
          items={samples
            .filter((other) => other.group === item.group && other !== item)
            .slice(0, 2)}
        />
      </section>
    </>
  )
}
