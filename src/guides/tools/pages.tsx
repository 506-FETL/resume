import { ArrowRight, ArrowUpRight, LockKeyhole } from 'lucide-react'
import { checker, match, examples, optimization } from '../navigation'
import { frontend, internship } from './examples'

function Editor({ job }: { job: boolean }) {
  return (
    <fieldset
      className='paper tool-editor'
      disabled
      aria-label={job ? match.label : checker.label}
    >
      <div className='tool-top'>
        <label htmlFor='resume-text'>简历正文</label>
        <a className='retry' href={job ? match.path : checker.path}>
          重新加载工具
        </a>
        <button type='button' id='sample'>
          填入示例
        </button>
      </div>
      <textarea
        id='resume-text'
        rows={job ? 4 : 9}
        autoComplete='off'
        spellCheck={false}
      />
      {job && (
        <>
          <label htmlFor='job-text'>职位描述（JD）</label>
          <textarea
            id='job-text'
            rows={3}
            autoComplete='off'
            spellCheck={false}
          />
          <label htmlFor='terms'>
            指定关键词<span>（选填，用逗号分隔）</span>
          </label>
          <input
            id='terms'
            type='text'
            autoComplete='off'
            spellCheck={false}
            aria-describedby='terms-help'
          />
          <p id='terms-help'>填写后只查指定的词，可不填职位描述。</p>
        </>
      )}
      <p id='tool-error' role='alert' />
      <div className='tool-actions'>
        <button type='button' id='run'>
          {job ? '查找关键词' : '检查简历'}
        </button>
        <button type='button' id='clear' disabled>
          清空
        </button>
      </div>
    </fieldset>
  )
}

function CheckExample() {
  return (
    <>
      <h2>这段实习经历有两处要改</h2>
      <blockquote>
        {internship.period}
        <br />
        {internship.position}
        <br />
        {internship.duty}
      </blockquote>
      <h3>对照实习证明改好后</h3>
      <p className='rewrite'>{internship.verified}</p>
      <p>
        是月份写反了，还是年份写错了？光看这段简历没法确定。翻出实习证明，核对起止年月，顺手把“某某公司”换成证明上的单位名称。
      </p>
    </>
  )
}

function MatchExample() {
  const [before, after] = frontend.rewrite.split('自动化测试')

  return (
    <>
      <h2>为什么没匹配到“自动化测试”？</h2>
      <h3>岗位要求</h3>
      <blockquote>{frontend.job}</blockquote>
      <h3>简历原文</h3>
      <blockquote>{frontend.project}</blockquote>
      <h3>改写后</h3>
      <p className='rewrite'>
        {before}
        <mark>自动化测试</mark>
        {after}
      </p>
      <p>
        这段脚本既提交了表单，又核对了报错信息，所以可以写“自动化测试”。如果你是自己点提交、逐条看提示，就写手工测试，注明测了哪些情况。
      </p>
    </>
  )
}

export function Tool({ job = false }: { job?: boolean }) {
  const other = job ? checker : match

  return (
    <>
      <div className='tool-head'>
        <div>
          <h1>{job ? match.label : checker.label}</h1>
        </div>
        <span>
          <LockKeyhole size={16} />
          内容不上传，离开页面即清空
        </span>
      </div>
      <noscript>
        <p>启用 JavaScript 后即可检查简历。</p>
      </noscript>
      <div className='reading tool'>
        <Editor job={job} />
        <aside>
          <section id='walkthrough'>
            {job ? <MatchExample /> : <CheckExample />}
          </section>
          <section
            id='report'
            hidden
            tabIndex={-1}
            aria-labelledby='report-title'
          >
            <h2 id='report-title' />
            {job && (
              <>
                <p id='job-changes' />
                <p>请读一遍原句。同义词可能漏掉，否定句里的词也会被算进去。</p>
              </>
            )}
            <dl />
            <div id='sample-revision' hidden>
              <h3>
                {job
                  ? '脚本能自动核对报错，可以这样写'
                  : '对照这份示例的实习证明'}
              </h3>
              <p>{job ? frontend.rewrite : internship.verified}</p>
              <button type='button' id='revise'>
                {job ? '用改写示例复查' : '用更正示例复查'}
              </button>
            </div>
            <button type='button' id='edit'>
              返回修改
            </button>
          </section>
        </aside>
      </div>
      <section className='next'>
        <h2>{job ? '匹配规则' : '检查范围'}</h2>
        {job ? (
          <p>
            最多查 24 个词，每个词只显示第一次出现的句子。英文不区分大小写，Java
            和 JavaScript 分开查。同义表达可能漏掉，“不会 Java”也会匹配到 Java。
          </p>
        ) : (
          <p>
            检查联系方式、教育和经历栏目标题、日期及未替换的占位文字，每类只报一处。分页和阅读顺序请在导出的
            PDF 里查看。
          </p>
        )}
        <a className='jump' href={other.path}>
          {other.label}
          <ArrowRight />
        </a>
        <a
          className='jump'
          href={
            job ? '/resume-writing/project-experience' : '/resume-writing/pdf'
          }
        >
          {job ? '项目经历怎么写' : '检查 PDF 的分页和复制顺序'}
          <ArrowRight />
        </a>
        <a className='jump' href={job ? optimization.path : examples.path}>
          {job ? '用 AI 修改项目经历' : examples.label}
          <ArrowRight />
        </a>
        <a className='jump' href='/optimize'>
          开始优化 <ArrowUpRight />
        </a>
      </section>
    </>
  )
}
