import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CodeXml,
  GraduationCap,
  Headphones,
  Lightbulb,
  Search,
  Palette,
  X,
} from 'lucide-react'
import { samples, type Sample } from './samples'
import { MarkedLine, Scribble } from './stationery'

const groups = [
  { label: '技术研发', icon: CodeXml },
  { label: '产品与设计', icon: Palette },
  { label: '运营与增长', icon: Lightbulb },
  { label: '销售与服务', icon: Headphones },
  { label: '职能与管理', icon: BriefcaseBusiness },
  { label: '校园与转行', icon: GraduationCap },
]

export function SampleLinks({
  items,
  directory = false,
}: {
  items: Sample[]
  directory?: boolean
}) {
  return (
    <ul className='jobs'>
      {items.map((item) => (
        <li
          key={item.slug}
          data-slug={directory ? item.slug : undefined}
          data-terms={
            directory
              ? [
                  item.group,
                  item.role,
                  item.label,
                  item.skills,
                  item.project,
                ].join(' ')
              : undefined
          }
        >
          <a href={item.path} aria-label={item.label}>
            <b>{item.shortLabel}</b>
            <span>{item.project}</span>
            <ArrowUpRight size={19} />
          </a>
        </li>
      ))}
    </ul>
  )
}

function RoleSearch() {
  return (
    <div className='role-search'>
      <a className='jump' href='#roles'>
        按岗位查找 <ArrowRight />
      </a>
      <search hidden>
        <Search size={21} />
        <input
          type='search'
          aria-label='搜索岗位、技能或项目'
          placeholder='搜索岗位、技能或项目'
          autoComplete='off'
          maxLength={80}
        />
        <button type='button' aria-label='清空搜索' hidden>
          <X size={18} />
        </button>
      </search>
    </div>
  )
}

function BinderClip() {
  return (
    <svg
      className='binder-clip'
      aria-hidden
      viewBox='0 0 74 68'
      fill='none'
      stroke='#192947'
      strokeWidth='2.6'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <path d='M22 37 18 17Q16 7 26 6L46 5Q58 5 56 16L52 36' fill='#f1f6ff' />
      <path d='m7 33 60-2-5 26-49 2Z' fill='#2454bf' />
      <path d='m10 41 54-2-3 16-47 2Z' fill='#182743' />
      <path d='m6 31 61-2 1 8-62 2Z' fill='#8cbbff' />
      <path
        d='M19 34h7l-2-16Q23 12 29 12L46 11Q51 11 50 17L48 33h7'
        stroke='#17243c'
        strokeWidth='7'
      />
      <path
        d='M19 34h7l-2-16Q23 12 29 12L46 11Q51 11 50 17L48 33h7'
        stroke='#ffd66b'
        strokeWidth='3.2'
      />
      <path d='M25 14q1-2 7-2' stroke='#fff' strokeWidth='2' />
    </svg>
  )
}

function Peek({ item }: { item: Sample }) {
  return (
    <article data-peek={item.slug} hidden={item !== samples[0]}>
      <header className='letterhead'>
        <strong>{item.name}</strong>
        <span>{item.role}</span>
      </header>
      <h3>{item.project}</h3>
      <del>{item.before}</del>
      <p>
        <MarkedLine item={item} />
      </p>
      <div className='skills'>{item.skills}</div>
      <a className='jump' href={item.path}>
        看全文与点评 <ArrowRight />
      </a>
    </article>
  )
}

export function ExampleList() {
  return (
    <>
      <div className='directory-head'>
        <h1>
          简历<Scribble>范例</Scribble>
        </h1>
        <RoleSearch />
      </div>
      <div className='directory' id='roles'>
        <nav className='job-index' aria-label='按领域查找'>
          {groups.map(({ label, icon: Icon }) => (
            <a className='ink' key={label} href={'#' + label}>
              <Icon size={18} />
              {label}
            </a>
          ))}
        </nav>
        <div>
          <p id='results' role='status' aria-live='polite' />
          {groups.map(({ label }) => {
            const entries = samples.filter((item) => item.group === label)

            return (
              <section className='job-group' key={label} id={label}>
                <h2>
                  {label}
                  <span>{entries.length}</span>
                </h2>
                <SampleLinks items={entries} directory />
              </section>
            )
          })}
        </div>
        <aside className='sample-preview' aria-label='项目摘录' hidden>
          <BinderClip />
          <template>
            {samples.map((item) => (
              <Peek item={item} key={item.slug} />
            ))}
          </template>
        </aside>
      </div>
    </>
  )
}
