import {
  ArrowRight,
  ArrowUpRight,
  LockKeyhole,
  ScanText,
  ListChecks,
} from 'lucide-react'
import { checker, match, examples, optimization } from '../navigation'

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
            指定关键词<span>（可选，逗号分隔）</span>
          </label>
          <input
            id='terms'
            type='text'
            autoComplete='off'
            spellCheck={false}
            aria-describedby='terms-help'
          />
          <p id='terms-help'>填了关键词就只查这些词，职位描述可留空。</p>
        </>
      )}
      <p id='tool-error' role='alert' />
      <div className='tool-actions'>
        <button type='button' id='run'>
          {job ? '对照关键词' : '检查简历'}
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
      <h2>实习经历里的两处疏漏</h2>
      <blockquote>
        2025.07 — 2025.03
        <br />
        某某公司 · 运营实习生
        <br />
        整理活动反馈，参与下次选题。
      </blockquote>
      <h3>日期写反了</h3>
      <p>对照实习证明核实起止月份。</p>
      <h3>“某某公司”没换掉</h3>
      <p>公开展示可以匿名，正式投递前记得换回公司名。</p>
    </>
  )
}

function MatchExample() {
  return (
    <>
      <h2>回归脚本算自动化测试吗？</h2>
      <h3>岗位要求</h3>
      <blockquote>熟悉 React，有组件库和自动化测试经验。</blockquote>
      <h3>简历原文</h3>
      <blockquote>用 React 搭建内部组件库，为表单控件编写回归脚本。</blockquote>
      <h3>要看脚本做了什么</h3>
      <p>
        脚本能自动运行并校验结果，可以写“为表单控件编写自动化测试”。手工回归就写测过哪些操作。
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
          仅在本机处理，离开后清空
        </span>
      </div>
      <noscript>
        <p>检查工具需要启用 JavaScript。</p>
      </noscript>
      <div className='reading tool'>
        <Editor job={job} />
        <aside>
          <section id='walkthrough'>
            <div className='sample-label'>
              {job ? <ScanText size={19} /> : <ListChecks size={19} />}检查示例
            </div>
            {job ? <MatchExample /> : <CheckExample />}
          </section>
          <section
            id='report'
            hidden
            tabIndex={-1}
            aria-labelledby='report-title'
          >
            <h2 id='report-title' />
            <dl />
            <p id='summary' />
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
            最多提取 24 个词，忽略英文大小写，Java 和 JavaScript
            分开查。每个词只列第一处原句。同义表达可能漏掉，否定句也会命中。匹配数不能预测录用机会。
          </p>
        ) : (
          <p>
            检查邮箱或电话、教育和经历标题、日期和占位文字，每类最多提示一处。特殊标题可能认不出来。分页和阅读顺序需要在导出的
            PDF 里核对。
          </p>
        )}
        <a className='jump' href={other.path}>
          {other.label}
          <ArrowRight />
        </a>
        <a className='jump' href={job ? optimization.path : examples.path}>
          {job ? '按岗位要求改写经历' : '简历范例'}
          <ArrowRight />
        </a>
        <a className='jump' href='/optimize'>
          AI 优化简历 <ArrowUpRight />
        </a>
      </section>
    </>
  )
}
