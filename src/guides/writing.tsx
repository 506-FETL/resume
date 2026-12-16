import { ArrowUpRight, ArrowDown, ArrowRight, Bookmark } from 'lucide-react'
import { articles, type Article } from './articles'
import { SampleLinks } from './examples'
import { PdfStudy } from './pdf-study'
import { studyHeading } from './pdf-observations'
import { samples } from './samples'
import { Binding, Scribble } from './stationery'
import { Workshop } from './workshop'

const chapters = [
  {
    title: '经历怎么选',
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

function FountainPen() {
  return (
    <svg
      className='fountain-pen'
      aria-hidden
      viewBox='0 0 204 140'
      stroke='var(--ink)'
      strokeWidth='3'
      strokeLinecap='round'
      strokeLinejoin='round'
      fill='none'
    >
      <path
        d='M6 134q60-10 41-13c-7-2-26 8-16 8l41-11'
        stroke='#2454bf'
        strokeWidth='2.5'
      />
      <g transform='rotate(-42 70 117)'>
        <path d='M70 117 99 104 123 111v15l-24 6Z' fill='#ffd469' />
        <path d='m71 117 28 1m-2-5a5 5 0 1 0 1 0Z' />
        <path d='M113 105q16 4 30-2l2 30q-14-5-32-2Z' fill='#315395' />
        <path d='M139 101q41-3 77 2c11 1 11 27-1 29l-76 2Z' fill='#3964c9' />
        <path d='m138 101-8 1v31h9Zm69 1 8 1-1 29-8 1Z' fill='#ffd469' />
        <path d='m146 107 50-1m-75 6h4' stroke='#fffef9' />
        <path d='m204 122-40 2-8-4 8-3 40-1Z' fill='#ffdd75' />
      </g>
    </svg>
  )
}

export function WritingDirectory() {
  const first = articles.find((item) => item.topic === chapters[0].topics[0])!

  return (
    <div className='journal'>
      <div className='flyleaf'>
        <h1>
          简历<Scribble>写作指南</Scribble>
        </h1>
        <div className='leaf'>
          <h2>{first.heading?.join('\n') ?? first.label}</h2>
          <p>{first.intro}</p>
          <a className='jump' href={first.path}>
            阅读全文 <ArrowRight />
          </a>
        </div>
        <FountainPen />
      </div>
      <Binding />
      <nav className='toc' aria-label='写作指南目录'>
        {chapters.map((section) => (
          <section className='chapter' key={section.title} id={section.title}>
            <h2>
              <Bookmark aria-hidden />
              {section.title}
            </h2>
            <ul>
              {section.topics.map((topic) => {
                const item = articles.find((guide) => guide.topic === topic)!

                return (
                  <li key={topic}>
                    <a
                      className='ink'
                      href={item.path}
                      data-intro={item.intro}
                      data-heading={item.heading?.join('\n')}
                      aria-current={item === first ? 'true' : undefined}
                    >
                      <span>
                        {item.heading?.map((part) => (
                          <span key={part}>{part}</span>
                        )) ?? item.label}
                      </span>
                      <ArrowUpRight aria-hidden />
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  )
}

function Contents({ item }: { item: Article }) {
  return (
    <>
      {item.sections.map((section, i) =>
        typeof section === 'string' ? (
          <a key={section} href={section === 'study' ? '#pdf-study' : '#case'}>
            {section === 'study' ? studyHeading : item.caseTitle}
          </a>
        ) : (
          <a key={section[0]} href={'#part-' + i}>
            {section[0]}
          </a>
        ),
      )}
    </>
  )
}

export function WritingGuide({ item }: { item: Article }) {
  const related = samples.filter((sample) => sample.topic === item.topic)
  const { action } = item

  const lead = related.find((sample) => sample.lead)

  if (!related.length || ('sample' in action && !lead))
    throw new Error('指南缺少对应范例 ' + item.topic)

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
          <h1>
            {item.heading?.map((phrase) => (
              <span key={phrase}>{phrase}</span>
            )) ?? item.label}
          </h1>
          <p className='opening'>
            {item.intro}
            {lead && (
              <a href={lead.path} className='jump'>
                查看{lead.label} <ArrowRight />
              </a>
            )}
          </p>
          {item.sections.map((section, i) => {
            if (section === 'study') return <PdfStudy key='study' />
            if (typeof section === 'string')
              return <Workshop key='case' item={item} />

            const [title, ...paragraphs] = section

            return (
              <section id={'part-' + i} key={title}>
                <h2>{title}</h2>
                {paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </section>
            )
          })}
          {'path' in action && (
            <a className='primary' href={action.path}>
              {action.label}
              <ArrowRight />
            </a>
          )}
        </article>
      </div>
      <section className='related'>
        <h2>相关范例</h2>
        <SampleLinks items={related} />
      </section>
    </>
  )
}
