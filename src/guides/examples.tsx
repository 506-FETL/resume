import { samples, type Sample } from './samples'

export function ExampleList({ except }: { except?: Sample }) {
  return (
    <div className='examples'>
      {samples
        .filter((item) => item !== except)
        .map((item) => (
          <article key={item.path}>
            <div>
              <h2>
                <a href={item.path}>
                  {item.label} <span aria-hidden='true'>↗</span>
                </a>
              </h2>
              <p>{item.question}</p>
            </div>
            <blockquote>{item.focus}</blockquote>
          </article>
        ))}
    </div>
  )
}

export function ResumeExample({ item }: { item: Sample }) {
  return (
    <>
      <div className='reading'>
        <article className='paper'>
          <header>
            <div>
              <h2>{item.name}</h2>
              <p>{item.role}</p>
            </div>
            <span>{item.email}</span>
          </header>
          <p>{item.intro}</p>
          <h3>教育背景</h3>
          <p>{item.education}</p>
          <h3>{item.slug === 'new-graduate' ? '校园经历' : '工作经历'}</h3>
          <div className='period'>
            <strong>{item.experience}</strong>
            <span>{item.period}</span>
          </div>
          <p>{item.duties}</p>
          <h3>项目经历</h3>
          <div className='period'>
            <strong>{item.project}</strong>
            <span>{item.projectDate}</span>
          </div>
          <p>{item.focus}</p>
          <p>{item.evidence}</p>
          <h3>相关技能</h3>
          <p>{item.skills}</p>
        </article>
        <aside>
          <h2>{item.note}</h2>
          <h3>原来的写法</h3>
          <blockquote>{item.before}</blockquote>
          <h3>为什么这样改</h3>
          <p>{item.reason}</p>
          <h3>换成你的经历</h3>
          <p>{item.check}</p>
          <h3>面试前准备什么</h3>
          <p>{item.proof}</p>
          <a href='/resume'>写自己的简历 ↗</a>
        </aside>
      </div>
      <section className='related'>
        <h2>其他简历范例</h2>
        <ExampleList except={item} />
      </section>
    </>
  )
}
