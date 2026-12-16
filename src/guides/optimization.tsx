import { checker, match } from './navigation'
import { developer } from './samples'

export function OptimizationGuide() {
  return (
    <div className='reading'>
      <article className='paper review'>
        <h2>仓库盘点工具，怎么写进简历？</h2>
        <h3>岗位要求</h3>
        <p>手持终端断网时仍能录入盘点结果，恢复连接后可以继续提交。</p>
        <h3>原文</h3>
        <blockquote>{developer.before}</blockquote>
        <h3>先核实三件事</h3>
        <dl>
          <dt>断网时数据存在哪里？</dt>
          <dd>我负责把待提交记录写入浏览器的 IndexedDB。</dd>
          <dt>什么时候重新提交？</dt>
          <dd>网络恢复后，前端用原记录编号重试，确认成功后清理本地记录。</dd>
          <dt>谁处理重复请求？</dt>
          <dd>我和后端约定编号规则，服务端负责识别重复请求。</dd>
        </dl>
        <h3>根据已确认的信息改写</h3>
        <p>
          <mark>{developer.focus}</mark>
        </p>
        <p>
          这段描述交代了保存位置和重试时机。如果你只实现了离线录入，就保留第一句，再补上你实际做过的验证。
        </p>
        <a href={developer.path}>查看完整的前端开发简历范例 ↗</a>
      </article>
      <aside>
        <h2>让 AI 先问，再改</h2>
        <p>把下面这段提示词和你的项目原文、目标岗位要求一起交给助手。</p>
        <blockquote className='prompt'>
          请对照岗位要求，逐句指出简历里已经有证据的内容。对缺失的信息先问我，等我回答后再改写。只使用我确认的事实，分清个人和团队的工作，保留原文供我核对，不添加未经确认的数字。
        </blockquote>
        <h3>提交前再读一次</h3>
        <p>
          逐项核对技术名词、时间、职责和结果。岗位要求中没有做过的部分可以留空。用
          ATS 纯文本预览检查读取顺序，评分仅供自查，无法预测录用结果。
        </p>
        <h3>先做免费自查</h3>
        <p>
          粘贴简历文字，检查日期和占位内容，或对照岗位要求查找原句。两项工具都能直接在浏览器里使用。
        </p>
        <a href={checker.path}>{checker.label} ↗</a>
        <a href={match.path}>{match.label} ↗</a>
        <h3>在工作台查看完整报告</h3>
        <p>
          登录后选择简历，查看报告里的原文和修改建议。需要针对具体岗位时，再对照职位描述检查遗漏。
        </p>
        <a href='/optimize'>打开简历优化 ↗</a>
      </aside>
    </div>
  )
}
