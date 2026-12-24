import { ArrowUpRight, Download } from 'lucide-react'
import { featured } from '../catalog/featured'
import {
  observation,
  standard,
  studyHeading,
} from '../catalog/pdf-observations'

export function PdfStudy() {
  const rows = featured.map((item) => ({ ...item, ...observation(item) }))

  const csv =
    [
      [
        '模板',
        '版本',
        '页数',
        '纸面邮箱行数',
        'PDFKit 全选顺序',
        'pdftotext 提取顺序',
      ],
      ...rows.map((row) => [
        row.label,
        'v' + row.version,
        row.pages,
        row.lines,
        row.selection ?? standard,
        row.extraction ?? standard,
      ]),
    ]
      .map((fields) => fields.join(','))
      .join('\r\n') + '\r\n'

  return (
    <section id='pdf-study'>
      <h2>{studyHeading}</h2>
      <p>
        如果邮箱在 PDF
        里只占一行，复制出来就一定能直接用吗？我们给沈禾的简历填了一个 47
        个字符的邮箱。默认模板上看着完整，用 macOS 的 PDFKit
        全选，地址中间却多了换行。
      </p>
      <p>
        “邮箱”一栏数的是纸面上的行数。我们先用 PDFKit 全选，再用 pdftotext
        提取文字，逐项核对两份结果。
      </p>
      <table>
        <caption>沈禾的前端开发简历 · 虚构样本 · A4 纸</caption>
        <thead>
          <tr>
            <th scope='col'>模板</th>
            <th scope='col'>页数</th>
            <th scope='col'>邮箱</th>
            <th scope='col'>复制和翻页时留意什么？</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope='row'>
                <a href={row.path}>{row.label}</a> <span>v{row.version}</span>
              </th>
              <td>{row.pages} 页</td>
              <td>{row.lines} 行</td>
              <td>{row.finding}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <a
        className='jump'
        download='十款简历模板文字顺序.csv'
        href={
          'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csv)
        }
      >
        下载两种方法的文字顺序 <Download />
      </a>
      <h3>怎么用自己的简历试一遍？</h3>
      <p>
        全选 PDF，粘贴到纯文本里，搜一下完整的邮箱地址。搜不到，就从 @
        往两边看。我们用 PDFKit
        读出的十份文本，邮箱里都有换行。去掉空白后，十份地址才都和原文一致。
      </p>
      <p>
        再找学校和实习单位。比如彩块履历轴，左边写学校，右边写实习。两种工具读到的先后顺序不同。上传后，记得看一眼招聘网站有没有把两段经历的日期填反。
      </p>
      <details>
        <summary>查看测试样本和步骤</summary>
        <p>
          2026 年 12 月 17 日在 macOS 27.2.1 上复测。用 GResume 第 2
          版应届生示例，把姓名改成沈禾，邮箱换成
          shen.he.frontend.campus.recruitment@example.com。保留各模板默认字号、行距和页边距。
        </p>
        <p>
          从编辑器点“导出 PDF”，用 Chromium 147.0.7727.15 打印生成的 A4
          副本。分别关闭和开启背景图形。用 PDFKit 全选整份文档，再用 Poppler
          26.07.0 的 pdftotext
          默认设置读一次。按姓名、邮箱、学校、实习单位、社团、项目、技能和自评在文本中第一次出现的位置排序。
        </p>
        <p>
          测试页底时，在项目末尾加上一段“核对第 01
          组报名记录，逐项检查活动名称、报名时间和签到状态。”接着逐段追加，每段编号加一。表中只列未加段落的结果。
        </p>
        <p>
          用浅蓝卡片时，我们多写了一段项目经历，翻到第二页只看到“的交付。”碰到这种情况，可以先找找项目经历里有没有两句在说同一件事，合并后再导出一遍。
        </p>
        <p>
          不同字体、阅读器和招聘系统的结果可能不同。反馈时请注明模板、版本和阅读器，隐去个人信息。
        </p>
        <a className='jump' href='https://github.com/506-FETL/resume/issues'>
          反馈测试问题 <ArrowUpRight />
        </a>
      </details>
    </section>
  )
}
