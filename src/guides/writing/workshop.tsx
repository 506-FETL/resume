import { ArrowDown, ArrowRight } from 'lucide-react'
import type { Article } from '../catalog/articles'
import { ApplicationSheet } from './application-sheet'

function Exhibit({ topic }: { topic: string }) {
  switch (topic) {
    case 'metrics':
      return (
        <table>
          <caption>工作日收到的普通工单</caption>
          <thead>
            <tr>
              <th>月份</th>
              <th>24 小时内回复</th>
              <th>总数</th>
              <th>回复率</th>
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
              <td colSpan={4}>5 月比 4 月高 12 个百分点</td>
            </tr>
          </tfoot>
        </table>
      )
    case 'applications':
      return (
        <dl className='itinerary'>
          <dt>6 月 3 日</dt>
          <dd>官网投递《社区运营-0603.pdf》</dd>
          <dt>6 月 6 日</dt>
          <dd>收到改期邮件，已确认新时间</dd>
          <dt>6 月 9 日</dt>
          <dd>准备阅读周的报名表和签到统计</dd>
          <dt>6 月 10 日</dt>
          <dd>视频面试，下午两点（北京时间）</dd>
        </dl>
      )
    case 'no-internship':
      return (
        <table>
          <caption>发给场地组的名单（节选）</caption>
          <thead>
            <tr>
              <th>摊位</th>
              <th>报名情况</th>
              <th>用电</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>旧书</td>
              <td>两次报名，已合并</td>
              <td>需要插座</td>
            </tr>
            <tr>
              <td>文具</td>
              <td>已确认</td>
              <td>无需用电</td>
            </tr>
          </tbody>
        </table>
      )
    case 'career-change':
      return (
        <dl className='itinerary'>
          <dt>早班来电</dt>
          <dd>“这笔退货昨晚交给谁了？”</dd>
          <dt>第一版</dt>
          <dd>写上经办人和处理状态</dd>
          <dt>试用一周</dt>
          <dd>“知道找谁了。单子在哪儿查？”</dd>
        </dl>
      )
    case 'ai-rewrite':
      return (
        <div className='query'>
          <b>听写稿和章节表能证明什么？</b>
          <p>
            <del>主导策划</del> 文件里只有校对和时间标记。
          </p>
          <p>
            <del>整季</del> 看不出参与了多少期。
          </p>
          <p>
            <del>增长 30%</del> 没有收听数据。
          </p>
        </div>
      )
    case 'pdf':
      return (
        <div
          className='print-break'
          role='img'
          aria-label='调整前，项目经历的标题单独落在第一页底部。调整后，标题和正文一起从第二页开始。'
        >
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
          <dd>用 SQL 导出盘点日的账面库存</dd>
          <dt>我</dt>
          <dd>合并两张表，找出数量对不上的货品</dd>
          <dt>仓管员</dt>
          <dd>拿着差异清单到库区复点</dd>
        </dl>
      )
    case 'project-experience':
      return (
        <ol className='chain' aria-label='修改前的预约流程'>
          <li>顾客提交预约，前台收到预约单。</li>
          <li>手机没收到回复，提示超时。</li>
          <li>顾客重新提交，前台多出一张相同的单。</li>
        </ol>
      )
    case 'summary':
      return (
        <dl className='itinerary'>
          <dt>同一笔订单</dt>
          <dd>周六凌晨 1 点成交</dd>
          <dt>店长交班</dt>
          <dd>记在周五的夜班</dd>
          <dt>财务对账</dt>
          <dd>记在周六的日报</dd>
        </dl>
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
        {item.before && (
          <div>
            <h3>{item.firstLabel}</h3>
            <p>{item.before}</p>
          </div>
        )}
        <Exhibit topic={item.topic} />
        {item.after && (
          <>
            {!versions && <ArrowDown size={20} />}
            <div>
              <h3>{item.secondLabel}</h3>
              <p>{item.after}</p>
            </div>
          </>
        )}
      </div>
      {item.topic === 'applications' && <ApplicationSheet />}
      {versions && (
        <a className='jump records-link' href='/resume-writing/applications'>
          用投递记录表区分两份简历 <ArrowRight />
        </a>
      )}
    </section>
  )
}
