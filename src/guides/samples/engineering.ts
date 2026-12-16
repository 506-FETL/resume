export const engineering = [
  {
    slug: 'java-developer',
    group: '技术研发',
    topic: 'project-experience',
    templateId: 'classic-ribbon',
    label: 'Java 后端工程师简历范例',
    description:
      '支付平台重发通知后，同一笔钱入了两次账。周弈在 Java 项目经历里写下了判重规则、事务处理和并发测试结果。',
    name: '周弈',
    role: 'Java 后端工程师',
    email: 'zhou.yi@example.com',
    education: '软件工程 · 本科 · 2022 年毕业',
    skills: 'Java、Spring Boot、MySQL、JUnit',
    experience: '岸集商贸 · 后端开发',
    period: '2022.07 — 至今',
    duties:
      '维护订单查询、支付回调和退款接口，协助财务排查重复流水，为客服开发按交易流水号查询订单的功能。',
    project: '商户收款系统 · 支付回调',
    projectDate: '2025.02 — 2025.04',
    focus:
      '追查重复入账的收款流水，定位到支付平台重发的回调通知。在 MySQL 收款表中为平台交易号加上唯一约束，将流水写入和订单状态更新放在同一事务内。',
    mark: '为平台交易号加上唯一约束',
    evidence:
      '并发发送两次相同通知，确认只入账一次。同一交易号的金额不一致时，保留原订单状态并转人工核对。',
    proofMark: '同一交易号的金额不一致',
    before: '改造支付接口，处理重复回调。',
    reason:
      '周弈写出了同一笔付款为什么会入账两次，还交代了唯一约束加在哪个字段上。如果你也在技能栏里写了“熟悉 MySQL”，不妨用一个类似的项目说明你怎么设计表、处理异常。',
    proof: '如果第二条通知的金额不同，直接返回上一次的处理结果会漏掉什么问题？',
  },
  {
    slug: 'python-developer',
    group: '技术研发',
    topic: 'skills',
    templateId: 'indigo-masthead',
    label: 'Python 开发工程师简历范例',
    description:
      '陆枫用 pandas 分批导入供应商发来的商品清单。中断后重新导入时遇上同名文件，文件摘要和原始行号各有用处。',
    name: '陆枫',
    role: 'Python 开发工程师',
    email: 'lu.feng@example.com',
    education: '信息与计算科学 · 本科 · 2021 年毕业',
    skills: 'Python、pandas、PostgreSQL、pytest',
    experience: '杉海供应链 · 数据开发',
    period: '2023.04 — 至今',
    duties:
      '用 Python 解析供应商发来的商品清单，维护各家表头与系统字段的对应关系。为运营人员提供可下载的错误清单，标明出错行和原因。',
    project: '供应商商品清单导入',
    projectDate: '2025.03 — 2025.06',
    focus:
      '用 pandas 分块读取清单，将通过校验的商品写入暂存表。每批提交后记录文件摘要和原始行号，再次导入时据此续读，文件有改动则另开批次。',
    mark: '记录文件摘要和原始行号',
    evidence:
      '用 pytest 对比中断续读和完整导入的结果，检查以 0 开头的货号是否完整、跳过空行后报错行号能否对应到原表。',
    proofMark: '以 0 开头的货号',
    before: '使用 Python 编写导入脚本，支持断点续跑。',
    reason:
      '供应商改完清单，文件名可能一点没变。陆枫特意写了“文件摘要”和“原始行号”。前者用来识别文件，后者用来找回导入进度，正好回答了面试官读到“断点续跑”时可能追问的两个问题。',
    proof:
      '表里同时有 0012 和 12 两个货号。你会怎么读这一列，又怎么验证它们没有合并？',
  },
  {
    slug: 'qa-engineer',
    group: '技术研发',
    topic: 'project-experience',
    templateId: 'sky-cards',
    label: '软件测试工程师简历范例',
    description:
      '一张优惠券分给两件商品，第二次退款时多退了一分钱。唐悦的测试简历保留了复现条件和判断退款金额的依据。',
    name: '唐悦',
    role: '软件测试工程师',
    email: 'tang.yue@example.com',
    education: '电子信息工程 · 本科 · 2023 年毕业',
    skills: '接口测试、SQL、Playwright、等价类划分',
    experience: '溪谷商城 · 测试工程师',
    period: '2023.07 — 至今',
    duties:
      '参与商城售后需求评审，按支付方式编写退款用例。发版前核对客服后台的退款记录和买家订单页显示的金额、状态。',
    project: '组合优惠订单部分退款测试',
    projectDate: '2025.06 — 2025.08',
    focus:
      '根据结算规则计算每件商品应分摊的优惠，单列尾差由最后一件商品承担的情况。保持订单内容不变，调换两件商品的退款顺序，复现第二次退款多退一分钱的问题。',
    mark: '调换两件商品的退款顺序',
    evidence:
      '在缺陷单中附上订单明细和每次应退、实退的金额。修复后复测两种退款顺序，将两组用例纳入回归测试。',
    proofMark: '两组用例纳入回归测试',
    before: '负责优惠券退款测试，跟进缺陷修复。',
    reason:
      '唐悦先按结算规则算出每件商品该退多少钱，再调换退款顺序做测试。写测试经历时，像这样把预期结果从哪里来、怎样复现缺陷写在一起，面试官更容易看出你设计用例的思路。',
    proof: '两件商品全部退完，退款总额刚好等于实付金额。两次退款就都算对了吗？',
  },
  {
    slug: 'android-developer',
    group: '技术研发',
    topic: 'skills',
    templateId: 'navy-sidebar',
    label: 'Android 开发工程师简历范例',
    description:
      '配送员填完异常说明去拍照，回到应用时表单却空了。沈旭用这次修复说明 Room 在运单草稿恢复中的作用。',
    name: '沈旭',
    role: 'Android 开发工程师',
    email: 'shen.xu@example.com',
    education: '计算机科学与技术 · 本科 · 2022 年毕业',
    skills: 'Kotlin、Room、ViewModel、Android Studio',
    experience: '云桥配送 · 移动端开发',
    period: '2022.09 — 至今',
    duties:
      '开发配送员 Android 客户端的签收和异常登记功能。到分拨站记录配送员扫码、拍照、切换运单的操作，整理低内存机型的回归用例。',
    project: '签收异常登记与草稿恢复',
    projectDate: '2025.04 — 2025.05',
    focus:
      '调用系统相机前，使用 Room 按运单号保存草稿。页面重建时恢复该运单的异常说明和照片路径，收到签收成功回执后再删除草稿。',
    mark: '按运单号保存草稿',
    evidence:
      '分别测试取消拍照、旋转屏幕和后台进程被回收后的草稿恢复。切换到另一张运单，确认不会显示上一单的异常说明。',
    proofMark: '后台进程被回收',
    before: '修复 Android 签收页偶发的数据丢失问题。',
    reason:
      '如果你也写过“修复数据丢失问题”，可以借鉴沈旭的写法。他从配送员打开相机写起，交代了进程回收后哪些数据要恢复，最后还测了换一张运单会不会带出上一单的内容。',
    proof: '转动屏幕后文字还在，为什么仍要单独测一次进程被回收的情况？',
  },
  {
    slug: 'ml-engineer',
    group: '技术研发',
    topic: 'metrics',
    templateId: 'classic-ribbon',
    label: '算法工程师简历范例',
    description:
      '客服追问和首条消息被拆到了两份数据里。蒋宁按会话重做评估，在简历里保留了换货和补发两类工单的误判分析。',
    name: '蒋宁',
    role: '算法工程师',
    email: 'jiang.ning@example.com',
    education: '统计学 · 硕士 · 2024 年毕业',
    skills: 'Python、scikit-learn、文本分类、误差分析',
    experience: '语桥服务 · 算法工程师',
    period: '2024.07 — 至今',
    duties:
      '负责客服工单分类模型的离线评估。每月抽样复核分错队列的工单，与客服组修订分类标签和标注示例。',
    project: '售后工单自动分类评估',
    projectDate: '2025.08 — 2025.10',
    focus:
      '抽查误判样本时，发现同一段对话的消息分散在训练集和验证集中。改为按会话划分训练集和验证集，分别计算换货、补发两类工单的精确率和召回率。',
    mark: '按会话划分训练集和验证集',
    evidence:
      '在同一验证集上比较关键词规则和分类模型。汇总缺件补发误判为整单换货的对话，提交标注组复核有争议的样本。',
    proofMark: '缺件补发误判为整单换货',
    before: '调整训练数据，提升工单分类准确率。',
    reason:
      '蒋宁在比较模型之前，先发现了同一段对话被拆进两份数据的问题。对招聘算法工程师的团队来说，这个细节很有参考价值。它说明候选人知道哪些样本会让评估结果偏高。',
    proof:
      '一条补发工单进了换货队列。它会影响哪个类别的精确率，又会影响哪个类别的召回率？',
  },
]
