import { ArrowRight, Download } from 'lucide-react'

const records = [
  [
    '公司',
    '岗位',
    '职位编号',
    '投递日期',
    '投递渠道',
    '简历附件',
    '进展',
    '下一步',
  ],
  [
    '青禾',
    '社区运营',
    'OP-12',
    '6 月 3 日',
    '官网',
    '社区运营-0603.pdf',
    '已确认改期',
    '6 月 10 日 14:00 视频面试（北京时间）',
  ],
  [
    '知简',
    '内容编辑',
    'ED-08',
    '6 月 4 日',
    '官网',
    '内容编辑-0604.pdf',
    '收到笔试题',
    '6 月 7 日前提交帮助文档改稿',
  ],
  [
    '知简',
    '产品助理',
    'PM-03',
    '6 月 4 日',
    '校招会',
    '产品助理-0604.pdf',
    '已投递',
    '6 月 11 日查看网申进度',
  ],
]

const csv = records.map((row) => row.join(',')).join('\r\n') + '\r\n'

export function ApplicationSheet() {
  return (
    <div className='application-sheet'>
      <h3>一家公司投了两个岗位，怎么记？</h3>
      <p>
        6 月 4 日，你投了知简的两个岗位。今天收到一封笔试邮件，标题里只写了
        ED-08。按编号找到内容编辑这一行，记下交稿日期。产品助理那一行仍然是“已投递”。
      </p>
      <a className='jump' href='/resume-writing/versions'>
        看看这两份简历分别怎么写 <ArrowRight />
      </a>
      <table>
        <caption>投递记录表（节选）</caption>
        <thead>
          <tr>
            <th>
              公司
              <br />
              职位编号
            </th>
            <th>简历附件</th>
            <th>进展</th>
          </tr>
        </thead>
        <tbody>
          {records.slice(1).map(([company, , code, , , file, progress]) => {
            const [role, suffix] = file.split('-')

            return (
              <tr key={code}>
                <th scope='row'>
                  {company} <span>{code}</span>
                </th>
                <td>
                  {role}-<wbr />
                  {suffix}
                </td>
                <td>{progress}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <a
        className='jump'
        download='投递记录表.csv'
        href={
          'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csv)
        }
      >
        下载投递记录表 <Download />
      </a>
      <label htmlFor='applications'>复制到表格</label>
      <textarea
        id='applications'
        rows={4}
        readOnly
        wrap='off'
        defaultValue={records.map((row) => row.join('\t')).join('\n')}
      />
    </div>
  )
}
