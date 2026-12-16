import type { CSSProperties } from 'react'
import { ArrowUp, ArrowUpRight } from 'lucide-react'
import {
  checker,
  examples,
  match,
  navigation,
  writing,
} from '@/guides/navigation'
import { Button } from '@/components/ui/button'
import { DURATION, EASE } from '@/lib/motion'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import ClosingDesk from './components/closing-desk'
import { CoverPaperclip, PaperMark } from './components/cover-marks'
import FeatureGuide from './components/feature-guide'
import VersionDemo from './components/version-demo'
import { useDeskMotion } from './hooks/use-desk-motion'
import { useHomeReading } from './hooks/use-home-reading'
import './homepage.css'

const coverTitle = '在线简历制作平台'

const reading = [
  { path: examples.path + '/new-graduate', label: '应届生简历范例' },
  { path: examples.path + '/frontend-developer', label: '前端开发简历范例' },
  writing,
  match,
]

const timing = {
  '--fast': `${DURATION.fast}s`,
  '--base': `${DURATION.base}s`,
  '--slow': `${DURATION.slow}s`,
  '--ease': `cubic-bezier(${EASE.out.join(',')})`,
} as CSSProperties

function WorkspaceLink({ compact = false }: { compact?: boolean }) {
  return (
    <Button asChild className={compact ? 'home-nav-entry' : 'home-entry'}>
      <a href={WORKSPACE_PATH}>
        进入工作台 <ArrowUpRight aria-hidden size={19} />
      </a>
    </Button>
  )
}

export default function PublicHomepage() {
  const { role, selectRole } = useHomeReading()
  const homeRef = useDeskMotion()

  return (
    <div
      ref={homeRef}
      className='public-home'
      id='top'
      style={timing}
      tabIndex={-1}
    >
      <a href='#main' className='home-skip'>
        跳到正文
      </a>
      <header className='home-mast'>
        <div className='home-width'>
          <a className='home-brand' href='#top' aria-label='GResume 首页'>
            <PaperMark /> GResume
          </a>
          <nav aria-label='首页导航'>
            {navigation.map(({ path, label }) => (
              <a key={path} href={path}>
                {label}
              </a>
            ))}
          </nav>
          <WorkspaceLink compact />
        </div>
      </header>
      <main id='main' tabIndex={-1}>
        <div className='cover-runway'>
          <section className='home-hero' aria-labelledby='home-title'>
            <div className='cover-spine' aria-hidden='true'>
              <i />
              <i />
            </div>
            <div className='cover-grain' aria-hidden='true' />
            <div className='cover-layout home-width'>
              <div className='cover-mastline'>
                <h1 id='home-title' aria-label={coverTitle}>
                  {Array.from(coverTitle, (letter) => (
                    <span
                      className='cover-letter'
                      key={letter}
                      aria-hidden='true'
                    >
                      {letter}
                    </span>
                  ))}
                </h1>
                <CoverPaperclip />
              </div>
              <div className='home-intro'>
                <p className='cover-lead'>一份简历，按岗位存成不同版本</p>
                <p className='cover-description'>
                  用 AI 对照岗位要求改写项目经历
                  <br />
                  记下投给哪家公司、哪天面试
                </p>
                <div className='home-actions'>
                  <WorkspaceLink />
                  <a className='check-link' href={checker.path}>
                    {checker.label} <ArrowUpRight aria-hidden size={16} />
                  </a>
                </div>
              </div>
              <div className='cover-object'>
                <VersionDemo role={role} onRoleChange={selectRole} />
              </div>
            </div>
          </section>
        </div>
        <FeatureGuide role={role} />
      </main>
      <footer
        id='after-guide'
        className='home-foot'
        aria-labelledby='end-title'
        tabIndex={-1}
      >
        <div className='end-layout home-width'>
          <div className='end-copy'>
            <h2 id='end-title'>
              写<span>自己</span>的简历
            </h2>
            <p>
              选模板开始写，也可以导入
              <br />
              已有的 PDF 或 Word 简历
            </p>
            <div className='home-actions'>
              <WorkspaceLink />
            </div>
          </div>
          <ClosingDesk role={role} />
        </div>
        <nav className='end-reading home-width' aria-label='写简历常用入口'>
          {reading.map(({ path, label }) => (
            <a href={path} key={path}>
              {label} <span aria-hidden>↗</span>
            </a>
          ))}
        </nav>
        <div className='end-colophon home-width'>
          <span className='end-brand'>
            <PaperMark /> GResume
          </span>
          <nav aria-label='简历指南'>
            {navigation.map(({ path, label }) => (
              <a key={path} href={path}>
                {label}
              </a>
            ))}
          </nav>
          <a href='#top'>
            回到封面 <ArrowUp size={15} aria-hidden />
          </a>
        </div>
      </footer>
    </div>
  )
}
