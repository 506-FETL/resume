import {
  ArrowUpRight,
  ArrowDown,
  ArrowRight,
  Check,
  Bookmark,
} from 'lucide-react'
import { articles, type Article } from './articles'
import { SampleLinks } from './examples'
import { samples } from './samples'
import { Scribble, Markup } from './stationery'
import { Workshop } from './workshop'

const chapters = [
  {
    title: '求职方向',
    topics: ['no-internship', 'career-change', 'summary'],
  },
  {
    title: '项目与技能',
    topics: ['project-experience', 'metrics', 'skills', 'ai-rewrite'],
  },
  {
    title: '投递前后',
    topics: ['versions', 'pdf', 'applications'],
  },
]

export function WritingDirectory() {
  return (
    <>
      <section className='cover journal'>
        <div>
          <h1>
            简历<Scribble>写作指南</Scribble>
          </h1>
          <nav className='chapter-links' aria-label='文章分类'>
            {chapters.map(({ title }) => (
              <a key={title} className='jump' href={'#' + title}>
                {title} <ArrowDown />
              </a>
            ))}
          </nav>
        </div>
        <Markup />
      </section>
      <div id='chapters'>
        {chapters.map((section) => (
          <section className='chapter' id={section.title} key={section.title}>
            <h2>{section.title}</h2>
            <ul>
              {section.topics.map((topic) => {
                const item = articles.find((guide) => guide.topic === topic)!

                return (
                  <li key={topic}>
                    <a href={item.path}>
                      <h3>{item.label}</h3>
                      <p>{item.caseTitle}</p>
                      <ArrowUpRight />
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

function Contents({ item }: { item: Article }) {
  return (
    <>
      <a href='#case'>{item.caseTitle}</a>
      {item.steps.map(([title], i) => (
        <a key={title} href={'#part-' + i}>
          {title}
        </a>
      ))}
      <a href='#review'>自查</a>
    </>
  )
}

export function WritingGuide({ item }: { item: Article }) {
  const related = samples.filter((sample) => sample.topic === item.topic)

  if (!related.length) throw new Error('指南缺少对应范例 ' + item.topic)

  return (
    <>
      <div className='lesson'>
        <nav className='contents' aria-label='文章目录'>
          <div className='desktop-index'>
            <strong>
              <Bookmark size={18} />
              目录
            </strong>
            <Contents item={item} />
          </div>
          <details>
            <summary>
              <Bookmark size={18} />
              目录 <ArrowDown size={16} />
            </summary>
            <Contents item={item} />
          </details>
        </nav>
        <article>
          <h1>{item.label}</h1>
          <p className='opening'>{item.intro}</p>
          <Workshop item={item} />
          {item.steps.map(([title, body], i) => (
            <section id={'part-' + i} key={title}>
              <h2>{title}</h2>
              <p>{body}</p>
            </section>
          ))}
          <section className='checklist' id='review'>
            <h2>自查</h2>
            <ul>
              {item.checks.map((check) => (
                <li key={check}>
                  <Check size={19} />
                  {check}
                </li>
              ))}
            </ul>
            <a className='primary' href={item.action.path}>
              {item.action.label}
              <ArrowRight />
            </a>
          </section>
        </article>
      </div>
      <section className='related'>
        <h2>相关范例</h2>
        <SampleLinks items={related} />
      </section>
    </>
  )
}
