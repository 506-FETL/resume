import { ArrowDown, ArrowRight } from 'lucide-react'
import type { Article } from './articles'

function Exhibit({ topic }: { topic: string }) {
  switch (topic) {
    case 'metrics':
      return (
        <table>
          <caption>普通工单首次回复时间（示例）</caption>
          <thead>
            <tr>
              <th>月份</th>
              <th>24 小时内</th>
              <th>总计</th>
              <th>占比</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>4 月</th>
              <td>36</td>
              <td>60</td>
              <td>60%</td>
            </tr>
            <tr>
              <th>5 月</th>
              <td>54</td>
              <td>75</td>
              <td>72%</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>72% − 60% = 12 个百分点</td>
            </tr>
          </tfoot>
        </table>
      )
    case 'applications':
      return (
        <dl className='itinerary'>
          <dt>6 月 3 日</dt>
          <dd>官网投递 · 社区运营-0603.pdf</dd>
          <dt>6 月 6 日</dt>
          <dd>收到改期邮件，已回复确认</dd>
          <dt>6 月 9 日</dt>
          <dd>核对活动复盘材料</dd>
          <dt>6 月 10 日</dt>
          <dd>北京时间 14 时 · 视频面试</dd>
        </dl>
      )
    case 'no-internship':
      return (
        <table>
          <caption>交给市集场地组的摊位表节选</caption>
          <thead>
            <tr>
              <th>摊位</th>
              <th>报名核对</th>
              <th>用电</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>旧书</td>
              <td>已合并重复项</td>
              <td>需要插座</td>
            </tr>
            <tr>
              <td>文具</td>
              <td>已确认</td>
              <td>不用电</td>
            </tr>
          </tbody>
        </table>
      )
    case 'career-change':
      return (
        <dl className='itinerary'>
          <dt>收集反馈</dt>
          <dd>晚班交接时，店员找不到退货负责人</dd>
          <dt>调整流程</dt>
          <dd>交接表增加负责人和待办状态</dd>
          <dt>复查效果</dt>
          <dd>早班同事知道找谁，仍不清楚去哪查单</dd>
        </dl>
      )
    case 'ai-rewrite':
      return (
        <div className='query'>
          <b>逐词核对</b>
          <p>
            <del>主导</del> 谁负责策划？
          </p>
          <p>
            <del>整季</del> 交付记录覆盖了哪几期？
          </p>
          <p>
            <del>增长 30%</del> 数据来自哪里？
          </p>
        </div>
      )
    case 'pdf':
      return (
        <div className='print-break' aria-label='分页前后对照'>
          <div>
            <i />
            <i />
            <i />
            <b>项目经历</b>
          </div>
          <ArrowRight />
          <div>
            <b>项目经历</b>
            <i />
            <i />
            <i />
          </div>
        </div>
      )
    case 'skills':
      return (
        <dl className='itinerary'>
          <dt>数据组</dt>
          <dd>用 SQL 取数，提供库存快照</dd>
          <dt>我</dt>
          <dd>合并盘点表，核对差异</dd>
          <dt>仓管员</dt>
          <dd>按清单复核现场数量</dd>
        </dl>
      )
    case 'project-experience':
      return (
        <ol className='chain'>
          <li>首次预约已写入</li>
          <li>响应丢失，按原编号重试</li>
          <li>前台只有一张预约单</li>
        </ol>
      )
    case 'summary':
      return (
        <div className='query'>
          <b>日结对照表</b>
          <p>服务对象 · 连锁门店的店长和财务</p>
          <p>难点 · 午夜之后的订单算在哪天</p>
          <p>用途 · 新店开业前试结账</p>
        </div>
      )
    default:
      return null
  }
}

export function Workshop({ item }: { item: Article }) {
  const versions = item.topic === 'versions'

  return (
    <section className='workshop' id='case'>
      <h2>{item.caseTitle}</h2>
      <div className={versions ? 'compare-versions' : 'drafts'}>
        <div>
          <h3>{item.firstLabel ?? '原句'}</h3>
          <p>{item.before}</p>
        </div>
        {!versions && (
          <>
            <Exhibit topic={item.topic} />
            <ArrowDown size={20} />
          </>
        )}
        <div>
          <h3>{item.secondLabel ?? '改写示例'}</h3>
          <p>{item.after}</p>
        </div>
      </div>
    </section>
  )
}
