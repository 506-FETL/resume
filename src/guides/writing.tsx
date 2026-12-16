import { ArrowUpRight, ArrowDown, ArrowRight, Bookmark } from 'lucide-react'
import { articles, type Article } from './articles'
import { SampleLinks } from './examples'
import { PdfStudy } from './pdf-study'
import { studyHeading } from './pdf-observations'
import { samples } from './samples'
import { Binding, Pencil, Scribble } from './stationery'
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

export function WritingDirectory() {
  return (
    <>
      <section className='cover journal'>
        <div className='flyleaf'>
          <h1>
            简历<Scribble>写作指南</Scribble>
          </h1>
          <Pencil />
        </div>
        <Binding />
        <nav className='chapter-links' aria-label='文章分类'>
          {chapters.map(({ title }) => (
            <a key={title} href={'#' + title}>
              <Bookmark aria-hidden />
              {title}
              <span aria-hidden />
              <ArrowDown aria-hidden />
            </a>
          ))}
        </nav>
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
