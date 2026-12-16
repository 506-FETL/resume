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
import { CoverPaperclip } from '../home/components/cover-marks'
import { samples, type Sample } from './samples'
import { Archive, Scribble } from './stationery'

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
            <b>{item.label.replace('简历范例', '')}</b>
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

function Peek({ item }: { item: Sample }) {
  return (
    <article
      data-peek={item.slug}
      data-style={item.templateId}
      hidden={item !== samples[0]}
    >
      <div className='snippet'>
        <CoverPaperclip />
        <h3>{item.name}</h3>
        <span>{item.role}</span>
        <h4>{item.project}</h4>
        <p>{item.focus}</p>
        <small>{item.skills}</small>
      </div>
      <a className='jump' href={item.path}>
        完整简历 <ArrowRight />
      </a>
    </article>
  )
}

export function ExampleList() {
  return (
    <>
      <section className='cover collection'>
        <div>
          <h1>
            简历<Scribble>范例</Scribble>
          </h1>
          <RoleSearch />
        </div>
        <Archive />
      </section>
      <div className='directory' id='roles'>
        <nav className='job-index' aria-label='按领域查找'>
          {groups.map(({ label, icon: Icon }) => (
            <a key={label} href={'#' + label}>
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
