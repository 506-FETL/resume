import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { SampleLinks } from './sample-links'
import { samples, type Sample } from '../catalog/samples/catalog'
import { examples, match } from '../navigation'
import { Pencil } from '../layout/stationery'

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
        aria-label={mark + (proof ? '，查看面试追问' : '，查看简历点评')}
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
        <h2>这份简历好在哪里？</h2>
        <del>{item.before}</del>
        <a
          href='#project'
          className='extract'
          aria-label={'回到项目原文，' + item.mark}
        >
          <mark>{item.mark}</mark>
          <ArrowRight size={18} />
        </a>
        <p>{item.reason}</p>
      </section>
      <div className='fieldwork'>
        <a href={item.article.path} className='jump'>
          {item.article.label}
          <ArrowRight />
        </a>
        <section id='interview'>
          <h3>面试追问</h3>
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
          {'templateTip' in item && <p>{item.templateTip}</p>}
          <a href={item.use} className='jump'>
            {item.use === '/template' ? '选择已安装模板' : '使用模板'}{' '}
            <ArrowUpRight />
          </a>
        </div>
      </div>
    </aside>
  )
}

function FrontendProjects() {
  return (
    <section id='frontend-projects'>
      <h2>同样做离线盘点，课程项目和在职项目怎么写？</h2>
      <div>
        <div>
          <h3>课程项目 · 独立完成</h3>
          <blockquote>
            独立开发图书盘点页，用 IndexedDB
            保存书号和数量。断网录入三本书，刷新页面后逐条核对，书号和数量都与录入时一致。
          </blockquote>
          <p>
            “刷新后还在”这几个字，面试时就能演示。先把其中一种书的库存从 1 改成
            2，再刷新一次，看看读到的是哪个数。如果只在浏览器里存过数据，写到这里就够了。
          </p>
        </div>
        <div>
          <h3>在职项目 · 与后端联调</h3>
          <blockquote>
            负责手持机端的提交和重试。与后端联调时，模拟仓库已入账、手持机没收到回执的情况。沿用原编号重发，后台仍只有一条盘点记录。
          </blockquote>
          <p>
            这句话最有用的地方是“沿用原编号”。林澈负责让两次请求带上同一个编号，后端同事负责去重。拿两次请求记录和后台的入账明细一对照，就能讲清楚各自做了什么。
          </p>
        </div>
      </div>
      <a href={match.path} className='jump'>
        对照职位描述检查项目经历 <ArrowRight />
      </a>
    </section>
  )
}

export function ResumeExample({ item }: { item: Sample }) {
  return (
    <>
      <header className='case-heading'>
        <h1>{item.label}</h1>
        {item.lead ? (
          <div className='case-actions'>
            <a className='primary' href={item.use}>
              {item.use === '/template'
                ? '选择已安装模板'
                : '预览' + item.template.label}{' '}
              <ArrowUpRight />
            </a>
            <a className='jump' href='/resume'>
              我的简历 <ArrowUpRight />
            </a>
          </div>
        ) : (
          <a className='primary' href='/resume'>
            开始写简历 <ArrowUpRight />
          </a>
        )}
      </header>
      <nav className='case-tabs' aria-label='页内导航'>
        <a href='#resume'>简历全文</a>
        <a href='#notes'>简历点评</a>
      </nav>
      <div className='study'>
        <ResumePaper item={item} />
        <Notes item={item} />
      </div>
      {item.slug === 'frontend-developer' && <FrontendProjects />}
      <section className='related'>
        <div className='line-title'>
          <h2>相关岗位</h2>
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
