import type { RoleGuide, WritingTopic } from './types'

function topic(title: string, words: string, question: string): WritingTopic {
  return { title, words: words.split(' '), question }
}

export const guides: RoleGuide[] = [
  {
    key: 'general',
    label: '通用岗位',
    aliases: [],
    topics: [
      topic(
        '明确个人分工',
        '负责 主导 独立 协作',
        '团队的任务是什么？你亲手交付了哪一部分？',
      ),
      topic(
        '说明解决过程',
        '梳理 排查 分析 设计',
        '遇到了什么阻碍？你为什么选这个办法？',
      ),
      topic(
        '交代实际结果',
        '交付 上线 验收 采用',
        '交付给谁？对方如何使用或验收？',
      ),
    ],
  },
  {
    key: 'fullstack',
    label: '全栈开发',
    aliases: ['全栈', 'fullstack', 'full stack', 'full-stack'],
    topics: [
      topic(
        '功能开发',
        '前端 后端 接口 API 服务 页面',
        '从页面交互到后台服务，你负责了哪些环节？',
      ),
      topic(
        '问题定位',
        '排查 性能 请求 日志 链路',
        '前后端联调时，你怎么定位出错的环节？',
      ),
      topic(
        '上线与维护',
        '上线 部署 回滚 监控 发布',
        '前后端如何分步发布？你如何确认旧版本仍然可用？',
      ),
    ],
  },
  {
    key: 'frontend',
    label: '前端开发',
    aliases: ['前端', 'front-end', 'frontend', 'React', 'Vue'],
    topics: [
      topic(
        '功能与工程实现',
        'React Vue TypeScript JavaScript 组件库',
        '你负责哪条用户流程？哪些部分由你抽成了可复用组件？',
      ),
      topic(
        '性能与体验',
        '性能 首屏 加载 渲染 Lighthouse',
        '具体哪一步慢？你如何定位瓶颈、验证改动？',
      ),
      topic(
        '质量与交付',
        '测试 监控 灰度 回归',
        '哪次线上问题促使你改进测试或发布流程？',
      ),
    ],
  },
  {
    key: 'backend',
    label: '后端开发',
    aliases: [
      '后端',
      '服务端',
      'backend',
      'back-end',
      'Java',
      'Golang',
      'Spring',
    ],
    topics: [
      topic(
        '服务与接口',
        '接口 API 服务 微服务',
        '服务支撑哪个业务环节？哪些边界和异常由你处理？',
      ),
      topic(
        '数据与性能',
        'SQL MySQL Redis 缓存 并发',
        '哪类请求出现瓶颈？压测条件和结果是什么？',
      ),
      topic(
        '可用性',
        '告警 重试 降级 容灾',
        '一次故障是怎样发现和恢复的？后来增加了什么保护？',
      ),
    ],
  },
  {
    key: 'product',
    label: '产品经理',
    aliases: ['产品经理', '产品策划', '产品负责人', 'product manager', 'PRD'],
    topics: [
      topic(
        '用户与需求',
        '需求 用户研究 访谈 调研',
        '谁在哪个环节遇到问题？你怎样确认它值得做？',
      ),
      topic(
        '方案取舍',
        '原型 PRD 评审 排期',
        '在时间和资源限制下，你保留了什么，推迟了什么？',
      ),
      topic(
        '上线验证',
        '转化 留存 指标 反馈',
        '上线后观察了什么？下一次迭代如何受影响？',
      ),
    ],
  },
  {
    key: 'design',
    label: '设计',
    aliases: ['设计师', '交互设计', '视觉设计', 'UI', 'UX', 'Figma'],
    topics: [
      topic(
        '场景与洞察',
        '调研 访谈 走查 可用性',
        '用户在什么任务中卡住？你怎样发现的？',
      ),
      topic(
        '设计决策',
        '原型 交互 视觉 Figma',
        '你尝试了哪些方案？通过什么反馈决定采用哪一个？',
      ),
      topic(
        '交付与复用',
        '组件 规范 设计系统 验收',
        '哪些交付物让后续页面更容易保持一致？',
      ),
    ],
  },
  {
    key: 'data',
    label: '数据分析',
    aliases: ['数据分析', '数据科学', '商业分析', 'BI', '分析师'],
    topics: [
      topic(
        '业务问题',
        '指标 口径 漏斗 留存',
        '分析前要做哪个业务决策？指标如何定义？',
      ),
      topic(
        '分析方法',
        'SQL Python 归因 实验',
        '你怎样验证假设，排除其他影响？',
      ),
      topic(
        '决策应用',
        '看板 报表 策略 建议',
        '谁用了你的结论，做了什么调整？',
      ),
    ],
  },
  {
    key: 'operations',
    label: '运营',
    aliases: ['运营', '用户增长', '社群', '投放'],
    topics: [
      topic(
        '人群与渠道',
        '用户 分层 渠道 社群',
        '面对哪类用户？选择该渠道的理由是什么？',
      ),
      topic(
        '活动执行',
        '活动 内容 策划 投放',
        '你负责了哪些动作？执行中如何应对变化？',
      ),
      topic(
        '效果复盘',
        '转化 增长 留存 复盘',
        '什么结果能说明活动效果？后续保留了哪些做法？',
      ),
    ],
  },
  {
    key: 'sales',
    label: '销售与客户成功',
    aliases: ['销售', '客户成功', '商务拓展', '客户经理'],
    topics: [
      topic(
        '客户开拓',
        '线索 客户 拓展 拜访',
        '如何找到合适的客户并确定需求？',
      ),
      topic(
        '推进成交',
        '方案 签约 合同 谈判',
        '成交的主要障碍是什么？你协调了哪些资源？',
      ),
      topic('长期维护', '回访 续约 培训 复购', '怎样帮助客户持续使用产品？'),
    ],
  },
  {
    key: 'finance',
    label: '财务与会计',
    aliases: ['财务', '会计', '审计', '出纳'],
    topics: [
      topic(
        '核算范围',
        '核算 对账 月结 凭证',
        '负责哪些账目和周期？如何核对准确性？',
      ),
      topic(
        '预算分析',
        '预算 成本 费用 差异',
        '哪笔支出出现偏差？你给出了什么解释？',
      ),
      topic('流程与内控', '内控 审核 风险 流程', '哪项检查曾帮助发现异常？'),
    ],
  },
]
