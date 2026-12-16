import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ScanText,
  ListChecks,
} from 'lucide-react'
import { checker, match, writing } from './navigation'
import { developer } from './samples'
import { Revision, Scribble } from './stationery'

export function OptimizationGuide() {
  return (
    <>
      <section className='cover optimize'>
        <div>
          <h1>
            AI 简历<Scribble>优化</Scribble>
          </h1>

          <a href='/optimize' className='primary'>
            开始优化 <ArrowUpRight />
          </a>
        </div>
        <Revision />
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
      <section className='dialogue'>
        <article>
          <h2>“优化弱网体验”怎么写得具体？</h2>
          <p>
            假设你应聘前端开发，招聘要求里有一条“有离线应用开发经验”。你给仓库做过一套盘点工具，简历上却只写了这么一句。
          </p>
          <blockquote>{developer.before}</blockquote>
          <dl>
            <dt>仓库里没信号，刚才扫的货要重新扫吗？</dt>
            <dd>不用。我把记录先存进浏览器的 IndexedDB，有网了再发。</dd>
            <dt>发出去以后，怎么知道仓库那边收到了？</dt>
            <dd>
              服务器确认收到，我才删掉本地记录。没收到回执，就用原来的编号再发一次，后端会按编号去重。
            </dd>
          </dl>
          <h3>
            <ArrowDown size={18} /> 修改后的项目经历
          </h3>
          <p className='answer'>{developer.focus}</p>
          <a href={developer.path} className='jump'>
            前端开发简历范例 <ArrowRight />
          </a>
        </article>
        <aside>
          <h2>让 AI 先问你几个问题</h2>
          <blockquote>
            这份工作要求有离线开发经验。读完我的盘点项目，你还想问什么？一次问一件事。等我答完，把我确认过的内容另写一版，别改原稿，也别编数字。
          </blockquote>
          <a className='jump' href={writing.path + '/ai-rewrite'}>
            AI 把经历写过头了怎么办？ <ArrowRight />
          </a>
        </aside>
      </section>
    </>
  )
}
