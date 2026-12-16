import { ArrowUpRight, ArrowUp, ChevronRight } from 'lucide-react'
import { PaperMark } from '../home/components/cover-marks'
import type { Guide } from './content'
import {
  examples,
  templates,
  optimization,
  type navigation,
  tools,
  writing,
} from './navigation'

const sections = [templates, examples, writing, optimization]

function Brand() {
  return (
    <a href='/' className='brand' aria-label='GResume 首页'>
      <PaperMark />
      GResume
    </a>
  )
}

export function GuideBody({
  page,
  trail,
}: {
  page: Guide
  trail: typeof navigation
}) {
  const parent = 'parent' in page ? page.parent : page

  return (
    <div id='top' className='guide-site'>
      <a className='skip' href='#content'>
        跳到正文
      </a>
      <header className='mast'>
        <div className='wrap'>
          <Brand />
          <nav aria-label='简历指南'>
            {sections.map((item) => (
              <a
                href={item.path}
                key={item.path}
                aria-current={
                  page.path === item.path
                    ? 'page'
                    : parent.path === item.path
                      ? 'true'
                      : undefined
                }
              >
                {item === writing ? '写作指南' : item.label}
              </a>
            ))}
          </nav>
          <a className='workspace' href='/workspace'>
            进入工作台 <ArrowUpRight size={17} />
          </a>
        </div>
      </header>
      <main
        id='content'
        className={'wrap section-' + parent.path.slice(1)}
        tabIndex={-1}
      >
        <nav className='trail' aria-label='面包屑'>
          {trail.map((item, i) =>
            i === trail.length - 1 ? (
              <span aria-current='page' key={item.path}>
                {item.label}
              </span>
            ) : (
              <a href={item.path} key={item.path}>
                {item.label}
                <ChevronRight aria-hidden size={13} />
              </a>
            ),
          )}
        </nav>
        {page.content}
      </main>
      <footer>
        <div className='wrap'>
          <Brand />
          <nav aria-label='相关指南'>
            {[...sections, ...tools]
              .filter((item) => item.path !== page.path)
              .map((item) => (
                <a key={item.path} href={item.path}>
                  {item.label}
                </a>
              ))}
          </nav>
          <a href='#top' className='to-top' aria-label='回到页首'>
            <ArrowUp size={18} />
          </a>
        </div>
      </footer>
    </div>
  )
}
