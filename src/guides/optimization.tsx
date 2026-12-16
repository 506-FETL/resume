import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ScanText,
  ListChecks,
} from 'lucide-react'
import { checker, match, writing } from './navigation'
import { developer } from './samples'
import { Markup, Scribble } from './stationery'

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
        <Markup ai />
      </section>
      <div className='tool-pair'>
        <a href={checker.path}>
          <ListChecks />
          <div>
            <b>{checker.label}</b>
            <p>检查日期、联系方式和占位文字</p>
          </div>
          <ArrowUpRight />
        </a>
        <a href={match.path}>
          <ScanText />
          <div>
            <b>{match.label}</b>
            <p>对照招聘要求，找到简历里的原句</p>
          </div>
          <ArrowUpRight />
        </a>
      </div>
      <section className='dialogue'>
        <article>
          <h2>离线盘点项目怎么写</h2>
          <p>
            岗位要求手持终端断网也能盘点，联网后补交记录。林澈的初稿没提这部分。
          </p>
          <blockquote>{developer.before}</blockquote>
          <dl>
            <dt>断网时，盘点记录存在哪里？</dt>
            <dd>我负责把待提交记录写入浏览器的 IndexedDB。</dd>
            <dt>什么时候重新提交？</dt>
            <dd>网络恢复就用原编号重试，确认成功后再清理本地记录。</dd>
            <dt>谁负责处理重复请求？</dt>
            <dd>我和后端约定编号规则，服务端负责识别重复请求。</dd>
          </dl>
          <h3>
            <ArrowDown size={18} /> 改写稿
          </h3>
          <p className='answer'>{developer.focus}</p>
          <a href={developer.path} className='jump'>
            前端开发简历范例 <ArrowRight />
          </a>
        </article>
        <aside>
          <h2>给 AI 的提示词</h2>
          <blockquote>
            对照岗位要求，问我负责了哪部分、遇到什么问题、怎么验证。一次问一件事。保留原稿，只用我确认过的事实改写，别补数字。
          </blockquote>
          <h3>核对分工</h3>
          <p>
            如果只做了离线录入，改写稿就保留第一句。服务端做的去重，别算进前端的工作。
          </p>
          <a className='jump' href={writing.path + '/ai-rewrite'}>
            逐句核对 AI 改写稿 <ArrowRight />
          </a>
        </aside>
      </section>
    </>
  )
}
