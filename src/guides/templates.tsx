import { examples } from './navigation'
import { TemplateList } from './template-detail'
import { designer } from './samples'

const formats = [
  {
    layout: 'single',
    name: '单栏简历模板',
    use: '项目描述较长，或需要按招聘要求逐项填写时，单栏能给每段经历留出完整行宽。',
    check:
      '先放最相关的项目。导出 PDF 后检查项目标题和第一条说明是否在同一页。',
  },
  {
    layout: 'split',
    name: '双栏简历模板',
    use: '只需放作品集链接、技能和联系方式时，把它们放在窄栏，给项目过程留出独立的阅读区域。',
    check:
      '分别检查左右两栏的页尾。复制 PDF 正文到纯文本里，看技能词是否打断了项目描述。',
  },
  {
    layout: 'timeline',
    name: '时间轴简历模板',
    use: '多段经历有清晰的先后关系时，用时间轴把每段经历和起止时间对齐。',
    check:
      '先列最近的经历。同一家公司有多个并行项目时，把项目归到对应职位下，避免看起来像频繁换工作。',
  },
]

function LayoutSample({ layout }: { layout: string }) {
  return (
    <div className={'sheet ' + layout} aria-hidden='true'>
      <div className='identity'>
        <b>{designer.name}</b>
        <span>{designer.role}</span>
        <small>{designer.email}</small>
        <strong>技能</strong>
        <span>Figma、原型</span>
      </div>
      <div className='entries'>
        <strong>项目经历</strong>
        <section>
          <small>2025.03 — 05</small>
          <b>退款申请页改版</b>
          <p>将可退余额放在申请金额旁，在输入框下显示超出的金额。</p>
        </section>
        <section>
          <small>2024.08 — 10</small>
          <b>售后组件规范</b>
          <p>整理金额输入、错误提示和确认弹窗的交互规范。</p>
        </section>
        <strong>教育背景</strong>
        <span>视觉传达设计 · 本科</span>
      </div>
    </div>
  )
}

export function TemplateGuide() {
  return (
    <>
      <section className='formats' aria-label='三种版式示意'>
        {formats.map((format) => (
          <article key={format.layout}>
            <LayoutSample layout={format.layout} />
            <h2>{format.name}</h2>
            <p>{format.use}</p>
            <p>
              <strong>排版检查</strong> {format.check}
            </p>
          </article>
        ))}
      </section>
      <section>
        <h2>看真实模板和填写示例</h2>
        <TemplateList />
      </section>
      <section className='next'>
        <h2>用最长的项目经历试排</h2>
        <p>
          打开模板库，按布局和风格筛选，再预览完整示例。创建简历后，先填入最长的项目描述和真实日期。若只多出一两行，先合并重复描述，再考虑调整间距。
        </p>
        <a href='/template'>打开简历模板库 ↗</a>
        <a href={examples.path}>按求职方向看范例</a>
      </section>
    </>
  )
}
