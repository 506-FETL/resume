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
            指定关键词<span>（可选，用逗号分隔）</span>
          </label>
          <input
            id='terms'
            type='text'
            autoComplete='off'
            spellCheck={false}
            aria-describedby='terms-help'
          />
          <p id='terms-help'>指定后只查这些词，无需填写职位描述。</p>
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
      <h2>投递前，先核对这段实习</h2>
      <blockquote>
        2025.07 — 2025.03
        <br />
        某某公司 · 运营实习生
        <br />
        整理活动反馈，参与下次选题。
      </blockquote>
      <h3>日期写反了</h3>
      <p>开始月份晚于结束月份。翻看实习证明，核对年份和月份后再修改。</p>
      <h3>公司名还是占位文字</h3>
      <p>
        如果这份简历用于正式投递，确认是否应当换成真实名称。公开展示时可以保留匿名写法。
      </p>
    </>
  )
}

function MatchExample() {
  return (
    <>
      <h2>没写出关键词，怎么改？</h2>
      <h3>岗位要求</h3>
      <blockquote>熟悉 React，有组件库和自动化测试经验。</blockquote>
      <h3>简历原文</h3>
      <blockquote>用 React 搭建内部组件库，为表单控件编写回归脚本。</blockquote>
      <h3>“自动化测试”没出现</h3>
      <p>
        如果脚本会自动运行并校验结果，可以写“为表单控件编写自动化测试”，再补充实际的触发条件和测试场景。只做过手工回归时，写清自己测试了哪些操作。
      </p>
    </>
  )
}

export function Tool({ job = false }: { job?: boolean }) {
  const other = job ? checker : match

  return (
    <>
      <noscript>
        <p>启用 JavaScript 后可以检查自己的文字，也可以直接阅读下方示例。</p>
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
            <dl />
            <p id='summary' />
            <button type='button' id='edit'>
              返回修改
            </button>
          </section>
        </aside>
      </div>
      <section className='next'>
        <h2>{job ? '怎样理解关键词匹配结果？' : '简历检查覆盖哪些内容？'}</h2>
        {job ? (
          <p>
            工具从职位描述中提取最多 24
            个词，忽略英文大小写，列出每个词在简历中首次出现的原句。Java 和
            JavaScript
            分开匹配。同义表达可能没有命中，否定句也可能含有关键词。请结合上下文核对职责，词数不能预测录用机会。
          </p>
        ) : (
          <p>
            工具查找常见邮箱或电话、教育和经历标题、日期及疑似占位文字。每类列出首个需要核对的地方。非常规标题可能无法识别。粘贴的纯文本不包含原始排版，导出
            PDF 后还要检查分页，并复制一段正文核对阅读顺序。
          </p>
        )}
        <a href={other.path}>{other.label} ↗</a>
        <a href={job ? optimization.path : examples.path}>
          {job ? '按岗位要求改写经历' : '查看完整简历范例'}
        </a>
        <a href='/optimize'>打开工作台简历优化 ↗</a>
      </section>
    </>
  )
}
