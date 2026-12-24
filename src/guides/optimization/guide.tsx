import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ScanText,
  ListChecks,
} from 'lucide-react'
import { checker, match, writing } from '../navigation'
import { OfflineScanner, DeliveryReceipt, ReviewLens } from './sketches'
import { developer } from '../catalog/samples/catalog'
import { MarkedLine, Scribble } from '../layout/stationery'

const steps = [
  {
    title: ['仓库里没信号，', '刚才扫的货要重新扫吗？'],
    icon: OfflineScanner,
    response: '不用。我把记录先存进浏览器的 IndexedDB，有网了再发。',
    draft: (
      <div className='question'>
        断网后呢？
        <svg
          aria-hidden
          viewBox='0 0 98 91'
          fill='none'
          stroke='currentColor'
          strokeWidth='4'
          strokeLinecap='round'
          strokeLinejoin='round'
        >
          <path d='M5 17C28 1 56 6 56 23C56 36 34 35 39 22C46 5 91 24 80 83M68 67L80 85L96 70' />
        </svg>
      </div>
    ),
    next: '下一步，再问一句',
  },
  {
    title: ['发出去以后，', '怎么知道仓库那边收到了？'],
    icon: DeliveryReceipt,
    response:
      '服务器确认收到，我才删本地记录。没收到回执就用原编号重发，后端按编号去重。',
    draft: <p>断网时将盘点记录暂存到 IndexedDB，恢复联网后再提交。</p>,
    next: '下一步，看改稿',
  },
  {
    title: ['修改后的项目经历'],
    icon: ReviewLens,
    response:
      '现在能看出记录存在哪里、断网后怎么补发，以及什么时候才能删掉本地记录。',
    draft: (
      <>
        <p>
          <MarkedLine item={developer} />
        </p>
        <a className='jump' href={developer.path}>
          看完整简历 <ArrowRight />
        </a>
      </>
    ),
    next: '从头看',
  },
]

export function OptimizationGuide() {
  return (
    <>
      <div className='directory-head'>
        <h1>
          AI 简历<Scribble>优化</Scribble>
        </h1>
        <a href='/optimize' className='primary'>
          开始优化 <ArrowUpRight />
        </a>
      </div>
      <section className='workpad' aria-label='项目经历改写示例'>
        <article>
          <h2>项目经历</h2>
          <h3>{developer.project}</h3>
          <del>{developer.before}</del>
          <div className='drafts' aria-live='polite'>
            {steps.map(({ draft, title }, index) => (
              <div
                key={title[0]}
                data-draft=''
                hidden={index !== steps.length - 1}
              >
                {draft}
              </div>
            ))}
          </div>
        </article>
        <div className='steps'>
          <h2>“优化弱网体验”怎么写得具体？</h2>
          <div className='turns' aria-live='polite'>
            {steps.map(({ title, icon: Icon, response, next }) => (
              <div className='turn' key={title[0]} data-next={next}>
                <h3>
                  <svg
                    viewBox='0 0 64 64'
                    fill='none'
                    aria-hidden
                    stroke='var(--ink)'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth='3'
                  >
                    <Icon />
                  </svg>
                  <span>
                    {title.map((part) => (
                      <span key={part}>{part}</span>
                    ))}
                  </span>
                </h3>
                <p>{response}</p>
              </div>
            ))}
          </div>
          <div className='turnbuttons' hidden>
            <button type='button' aria-label='上一步' disabled>
              <ArrowLeft />
            </button>
            <em />
            <button type='button' aria-label='下一步'>
              <ArrowRight />
            </button>
          </div>
        </div>
      </section>
      <div className='tool-pair'>
        <a href={checker.path}>
          <ListChecks />
          <b>{checker.label}</b>
          <ArrowUpRight />
        </a>
        <a href={match.path}>
          <ScanText />
          <b>{match.label}</b>
          <ArrowUpRight />
        </a>
      </div>
      <aside className='prompt'>
        <h2>让 AI 先问你几个问题</h2>
        <blockquote>
          这份工作要求有离线开发经验。读完我的盘点项目，你还想问什么？一次问一件事。等我答完，把我确认过的内容另写一版，别改原稿，也别编数字。
        </blockquote>
        <a className='jump' href={writing.path + '/ai-rewrite'}>
          AI 把经历写过头了怎么办？ <ArrowRight />
        </a>
      </aside>
    </>
  )
}
