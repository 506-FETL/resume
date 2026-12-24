# GResume 全仓迁移表与拆分顺序

2026-12-22 · [领域设计](2026-12-22-ddd-design.md)配套规格 · 待评审。这里定义可拆分、可回退的变更单位。批准前不改源码。

## 1. 文件如何查，谁先改

1. 在[全量表](2026-12-22-ddd-files.csv)按“当前路径”定位文件。归属批次表示主职责落位时间，候选主落点只记录一个主文件。其他职责按本文的拆分行处理。`__SPEC__` 遇到跨职责测试时拆成同域测试，真正跨域的契约才进入 `tests/`。
2. 查[优先依赖](2026-12-22-ddd-dependencies.csv)。一条边的到期可以早于调用者迁移。例如 B1 抽出跟进命令类型，助手马上改用该类型，B6 再搬工具主体。不能借“文件还没轮到”推迟修正。
3. 在[复核表](2026-12-22-ddd-review.csv)同时查来源和目标，先处理反向依赖，再查[责任矩阵](2026-12-22-ddd-matrix.csv)同一对单元的反方向。矩阵每行是一种有向关系。反向静态列供比较，不能再次相加。验收组对应[验收表](2026-12-22-ddd-acceptance.md)。
4. 迁移前按实际工作树更新增删项，记录旧文件拆成的全部新路径、调用者、例外移除时间和验证证据。新增文件必须有责任单元。候选路径变更可经评审调整，不据 CSV 机械执行批量重命名。

全量表基于 `5813fce6`，不包含本次新增的设计材料。工程根分布为 `src` 2,403、`api` 2、`server` 7、`supabase` 294、`scripts` 31、`tests` 125。候选移动 1,275 项，其中前端 1,175、函数 85、脚本 13、Node 2，含 145 个就近测试目录内的文件。另有 2,704 项主路径保持，仍需检查受影响的调用、契约和测试。**按依赖和用例分批决策，禁止按数量一次性改名。**

### 复核表如何得出

按当前引用的两个端点查全量表，再按候选路径推导层级。`src/modules/<单元>/<层>` 取层名，其他前端文件取 `src` 的下一段，外部运行环境取根目录。每条声明只取第一个匹配类别。不同声明可能具有相同来源和目标。以下共 983 条，含 44 条优先项，不能相加。只用于安排审查，不能将其全部视作架构违规。

| 类别   |  条数 | 命中条件和决定                                                                         |
| ------ | ----: | -------------------------------------------------------------------------------------- |
| 01     |    44 | 当前 lib → store、lib → features、store → features。按优先表逐条替换                   |
| 02     |    27 | 跨运行环境。核对 23 条前端 → Edge 共享、2 条 Node → 前端纯协议、2 条 API → Node 处理器 |
| 03、04 | 18、3 | 规则或契约指向外层，或契约指向领域实现。抽纯字段、投影、解析、显式输入                 |
| 05     |    94 | 用例指向具体服务、状态或 UI。绑定外移，保留纯协议、本域规则、技能与知识资源            |
| 06     |     2 | 基础层潜在业务依赖。富文本工具总导出带入上传，侧栏 Context 直接读取应用布局偏好        |
| 07     |   105 | 规则、契约、用例或适配器直接引用另一单元内部规则、用例或适配器。按公开授权复核         |
| 08     |   108 | 适配器、模块 UI 或状态引用装配层或异域状态。拆分状态生命周期，同域切片互用另验环       |
| 09     |   445 | 页面、宿主、流程、状态、模块 UI 或路由直接指向适配器。类型归契约，实例只在装配点创建   |
| 10     |    88 | 外层深引异域内部规则。改为窄查询或供公开使用的规则入口                                 |
| 11     |    47 | 尚未归类的跨目录路由动态引用。另两条已命中 09，合计 49 条                              |
| 12、13 |  0、2 | 模块 UI 读异域应用用例，以及剩余内层向 UI 的引用。检查评论响应类型对局部 store 的依赖  |

复核表是基于路径的第一轮筛选。实际拆分后用解析符号、公开入口、传递依赖和运行环境重新验证全图。矩阵只覆盖本地解析成功的边。忽略的资源、第三方库和副作用见验收表 F、N、X。

## 2. 批次、依赖、关闭条件

表中“范围”给出六个工程根内的主归属项数与候选改路径数。估算工作量时还要看引用、写入风险和测试缺口。一个批次分成多次可独立回退的变更。每次先把原调用改为可替换的输入，再抽规则、迁入口、迁测试，最后移除无消费者的临时转发。保留旧路径时限定到具体文件和批次。后续批次若需要先使用契约，先提供小契约，原适配器继续实现。

| 批次                  | 范围 / 改路径 | 先决条件、分步交付                                                                                  | 优先依赖到期，静态 / 类型 | 关闭证据及回退范围                                                                  |
| --------------------- | ------------: | --------------------------------------------------------------------------------------------------- | ------------------------: | ----------------------------------------------------------------------------------- |
| B0 建立基线           |       133 / 0 | 先复核存量和运行环境，再给新旧根同时加检查，最后冻结构建与覆盖基线                                  |                     0 / 0 | F、N、X。规则样例能检出绕过方式，旧目录仍受保护。误报只修检测器                     |
| B1 岗位试点           |      177 / 37 | B0 后先抽岗位引用、字段补丁协议与代次守卫，再拆查询、绑定、URL、展示，最后接跟进读写                |                     1 / 1 | T、I。当前岗位、重绑、A→B→A 与终态都保持。回退绑定和查询适配器，URL 不变            |
| B2 简历保存           |     207 / 100 | B0 后可先抽纯字段和映射。B1 的投递消费者切换后，再拆云端、本地、历史与文档                          |                     5 / 2 | D。字段映射同值、事务冲突和读回通过。回退调用实现，不能更改存量 SQL、IndexedDB 数据 |
| B3 分享与评论         |     271 / 200 | B1、B2 后拆选项与状态，再拆来源与发布，最后拆评论客户端、工作稿同步和 Edge 内部                     |                     6 / 3 | S、R、L、X。两种来源、三种用途与锚点成功。回退发布装配与客户端，不删除已产生的版本  |
| B4 工作台与库         |      144 / 41 | B2、B3 后先统一只读投影，拆 Node 处理器和前端流接管，最后切换列表和统计                             |                     1 / 0 | W、L、I、X。会话行先到、两卡与首屏下载基线相同。按既有路径恢复成对的客户端和处理器  |
| B5 模板、编辑、协作   |     573 / 368 | B2–B4 后依次迁创建交接、模板契约及源、纸面、文档协作、富文本协作                                    |                     6 / 0 | P、C、D。正式打印与缩略图分离，旧会话释放。按模板源、纸面、协作分别回退             |
| B6 材料、优化、助手   |     649 / 367 | B1–B5 后依次迁文件读取与导入、模型与配额、检查和岗位版、助手工具和会话                              |                    19 / 0 | E、Q、O、A、X。写确认、配额和副本断言通过。按用例回退，保留原工具名和请求格式       |
| B7 宿主、页面与基础层 |     396 / 141 | 各能力可独立消费后，清理应用装配、路由、身份绑定、骨架、通用 hooks 与组件。路由规则必须先兼容新入口 |                     0 / 0 | I、N、U。路由与分包核对，无过期转发。按路由族恢复准备与取消逻辑                     |
| B8 工程和最终收口     |      312 / 21 | B0–B7 的路径映射需随每个变更维护。此批最后整理脚本、共享函数内部和工程文档                          |                     0 / 0 | F、G、X 及全部业务组。逐项核销，无漏管路径。命令、脚本、工作流与引用成组回退        |

B3 完成时静态复核两条试点链路。检查用例能否只传内存端口、是否仍需整套 store、启动入口有没有新增同步依赖。若只能搬目录或仍得模拟整套应用，先修正设计再推广。表中关闭证据在全部迁移结束后统一实测，未实测的批次只记实现状态。

## 3. 截图涉及的根目录

### 3.1 server、api 与工作台

| 原位置                                                                                      | 目标或保留理由                                                                                                                                                     | 随动约束                                                                                                                                |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `api/workspace-start.ts`、`api/experience-file-view.mjs`                                    | 保留外部入口和部署文件，内部换处理器路径                                                                                                                           | URL、HTTP 方法、响应头、错误状态、Node ESM 扩展名和部署配置                                                                             |
| `server/workspace-start.ts`                                                                 | `server/workspace-start/handler.ts` 只控制正常流程。`request.ts` 接收请求与校验，`session.ts` 续期，`cards.ts` 读取，`response.ts` 负责两行流与失败响应            | 保留直接授权查询、刷新分支、字段及顺序。`server/workspace-start/__SPEC__/handler.test.ts` 跟随。处理器不导入浏览器账户                  |
| `server/experience-file-view/`                                                              | 保留 handler、errors、render、workbook 和类型声明的现有分工。Office 格式协议及声明同行到 `modules/experience/contracts`                                            | 继续可被原生 Node 解析。生成配置路径、文件类型、内容错误、超限与转换失败分别验证                                                        |
| `lib/supabase/dashboard-query.ts`、`workspace-start.ts` 和 `resume/list/dashboard-cards.ts` | `modules/workspace/contracts/dashboard-query.ts` 统一字段与排序。`flows/workspace/start/browser.ts` 只装配，分离流解码、请求匹配和会话回退。卡片查询在工作台适配器 | 前端及 Node 使用同一协议。`lib/supabase/client.ts` 的认证装配移 `app/runtime/supabase.ts`，通过参数绑定客户端，不能由适配器反向导入 app |

### 3.2 routes 与页面

保留 `policy.ts`、`visit.ts`、`page-entry.tsx` 作为路径策略、访问调度和页面包装入口。`visit` 只选准备函数与清理函数。把状态读取放在各能力绑定处。保留 `main.tsx`、`App.tsx` 和 `workspace-app.tsx` 对公开页、工作台和页面的延迟边界。

| 当前路由文件                                                    | `src/routes/` 下候选归组                                                | 需要一并检查                                               |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| account-pages                                                   | `account/pages.ts`                                                      | 登录、注册、找回、重置链接与返回路径                       |
| home、first-resume、mobile-navigation                           | `workspace/`                                                            | 首开交接，侧栏预热和点击复用同一加载器                     |
| editor/{entry,load,opening,toolbar}、library、history、template | `resume/`，其中 `editor/` 连同四个入口保留                              | 编辑器重依赖、工具栏和模板/历史准备不能跟随库页面下载      |
| experience、experience-target                                   | `experience/{prepare,target}.ts`                                        | 目标 ID、文件预取取消与错误回退                            |
| share、share-view                                               | `share/{manage,view}.ts`                                                | 分享管理和公开令牌读取隔离                                 |
| assistant、tracker、optimize                                    | `assistant/prepare.ts`、`tracker/prepare.ts`、`optimization/prepare.ts` | 对应导航意图、岗位 URL、会话和缓存准备。单独文件按任务命名 |
| changelog、changelog-release                                    | `updates/`                                                              | MDX 索引、未读状态和详细内容按需加载                       |

页面目录的 855 个文件都已登记。保留 `history` 结构、页面 store 与私有组件。`index.tsx` 只做组合。新增组件置于 `components/<kebab-case>/index.tsx`，禁止顶层辅助 TSX 被发现为新路由。以下逐组决定哪些应留在页面。

| 页面族                                                             | 留在页面内部                                                                                                       | 迁出或复核的工作                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| index、resume                                                      | 页面布局、当前视图、访问生命周期、骨架位置、选择状态                                                               | 工作台统计的读模型与失效订阅分开。库的摘要、页外搜索、预览准备由专门能力提供                                                                       |
| resume/editor                                                      | `hooks/{document,paper,templates,collaboration,checks}` 和表单分节、预览、工具栏、侧栏                             | 文档写队列、模板绑定、打印和协作租约独立。表单定义按身份、经历、能力分组，控件仍在编辑器                                                           |
| history、share、share/view                                         | 时间线、筛选、对比弹窗、分享管理表单、阅读缩放和移动布局                                                           | 版本来源、发布、公开访问、评论授权和定位规则。历史内容不能回退到当前工作稿                                                                         |
| template、experience                                               | 图库焦点与筛选、当前选中材料、详情面板和打开过程                                                                   | 模板目录及资源、原件读取、引用映射、预览器和上传分开                                                                                               |
| optimize                                                           | 分析、工具、编辑器、修复清单。`advanced-tools/shared` 的显示件归 `presentation`，文字匹配与建议归 `analysis-rules` | 11 个字段渲染器是同一扩展点，可保留。校验、ATS、证据和副本生成放优化模块                                                                           |
| tracker、assistant                                                 | 跟进看板、列表、抽屉、会话输入、消息与画布。保留页面私有钩子                                                       | `tracker/lib` 的选项、预载与简历资源区分 UI 钩子和复用查询。`assistant/runtime/message-persistence` 把可复用持久化交会话端口。迁出逻辑纳入全量测试 |
| login、sign-up、forgot-password、reset-password、profile、settings | 表单、回焦、输入与页面偏好                                                                                         | 账户恢复、会话切换、资料协议和通用账户控件                                                                                                         |
| changelog、[...all]                                                | 内容条目、阅读位置和兜底显示                                                                                       | 未读状态归宿主。不得将 MDX 正文或 404 变成所有路由的启动依赖                                                                                       |

### 3.3 lib、store、features、components 和 hooks 联动迁移

`src/lib` 共 522 项，含同目录测试与非代码资源。按候选表 511 项变更主路径，保留 `lib/data` 缓存算法、`diagnostics.ts`、`utils.ts`、`motion.ts`、`workspace-path.ts`、`supabase/edge-functions.ts` 等稳定入口。`lib/utils.ts` 和 `lib/motion.ts` 分别有 259 和 192 条静态入边，前者还受 `components.json` 与类名编译器约束。不能统一改成一个新桶文件。

| 当前实现                                                                                                                                                          | 主落点和必须拆开的次要职责                                                                                                                                                                                        | 必须随行的消费者或验证                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/job-context{,-store,-url}`、`lib/tracker`、`supabase/resume/{company,tracker-companies,job-profile,submissions}`                                             | 跟进的 domain/process、application、adapters、contracts。`job-context.ts` 分离参数校验、岗位行转换、读写、描述缓存。URL 在 routes，当前选择在 store                                                               | `store/tracker/workflow-save` 的 commands、queries 下沉，保留 state、账户监听、视图。岗位栏、助手、历史和分享消费窄引用                                                                                          |
| `lib/schema/resume`、`store/resume/{const,helpers}`                                                                                                               | `resume/contracts/schema` 放持久化协议。`form` 的 15 个直接文件按 identity、experience、qualifications 加共用定义归组。`contracts/fields.ts` 提供节键，`domain/fields.ts` 管默认值，`domain/snapshot.ts` 放纯转换 | 表单状态补丁留 store，Automerge 类型经适配器转换。`sanitizeDeep` 与状态修改分开。`form.ts`、`submissions.ts`、分享两个读取者和文档同步改用窄入口                                                                 |
| `lib/automerge/{document,repo,shared,runtime}`、`lib/supabase/resume/{document,form,config,get-by-id,read-owned-row,history}`                                     | 文档适配器处理数据格式、合并及持久化，application 管保存队列与回执。历史查询、变更、版本快照、恢复分开。`resume/index.ts` 停止聚合 ATS、公司和副本                                                                | `store/resume` 继续持有当前稿。`slices/document` 不再自己拼 SQL 或导入模板运行时，历史入口保留懒加载                                                                                                             |
| `lib/offline-resume-manager`、`resume-access`、`resume-sync-service`、`resume-id`、`resume-read-events`                                                           | 数据库、备份、恢复和迁移归简历。查询与变更分开。`library` 接摘要、最近和本地索引。`optimization` 接副本与谱系。`flows/resume/offline-transfer` 只协调登录和反馈                                                   | `resume-access` 的 get/list 与 update/delete 分离，写动作交简历命令。toast 由外层反馈。不得重建库或修改旧键                                                                                                      |
| `lib/share-purpose`、`lib/supabase/resume/share*`、`features/share`                                                                                               | share 管用途、版本来源与状态。`flows/share/publication/{create,source}` 组织岗位核对、历史快照、模板、锚点。`release-publication` 留 RPC 与错误映射，`share-request/view` 保持独立                                | `features/share/utils` 中 `deriveShareStatus` 与筛选类型下沉，联系人文案、`window.location`、选择器留 UI。`store/share/data` 去掉对 features 的引用                                                              |
| `features/resume-options`、`store/resume-library`、`lib/{resume-library-search,recent-resume-storage}`                                                            | 库的候选缓存、版本失效、用户订阅三分。选项查询分历史与分享适配器。原 history/queries/resumes 中的 getResumeHistoryResume 留在历史读取能力。列表状态按 listing、selection、actions、items 和已有 library 缓存分组  | `store/share/{ui,data}` 改调库公开能力。保留账户代次清理，订阅装配只有一个实例。`workspace-changes` 从写模块改为注入的变更通知                                                                                   |
| `features/resume-comments`、`lib/resume-comments`、`store/resume/working-document-sync`                                                                           | review 负责锚点协议、纯重定位、DOM 选区与几何、受控 API。客户端拆 transport 和 protocol，缓存独立。`flows/review/{threads,sync,guide,demo}` 各管自身生命周期                                                      | 响应规范化脱离评论 UI store。模板字段和助手仅引用无 DOM 的投影协议。`components/resume/fields` 接入审阅流程                                                                                                      |
| `lib/resume-template`、`features/{resume-preview,template-catalog,resume-creation}`                                                                               | template 负责绑定、声明约束、资源与显示。declarative 按 binding、constraints、styles、schema 分。source 按 catalog、resources、transport 分。创建时的一次性交接由 creation 持有                                   | `store/resume-template` 留目录和资源状态。`flows/resume/creation` 接现有创建向导，`flows/template/{preview,catalog}` 各自消费。模板类型与公开序列化分开。preview-font 仍由正式预览按需导入，缩略图不可触发该入口 |
| `lib/collaboration`、`automerge/collaboration`、`hooks/collab`                                                                                                    | `store/collaboration/session` 按 guest、host、lifecycle 分。文档与网络适配器分开。richtext 按 caret、document、transport、binding 分组                                                                            | 访客、主持、停止、会话清理和富文本 store 五处改用绑定文档的接口。`collaboration/ui` 是同步通道，归适配器。Yjs 与 Automerge 协议保持各自职责                                                                      |
| `lib/experience-sources`、`features/experience-sources`、`store/experience-sources`                                                                               | experience 区分文件、远程调用、预览、元数据、正文与上传。`flows/experience` 分 library、original-preview、upload、relations。UI 图标和展示参数归模块                                                              | 数据访问接收代次、取消与释放能力。保留 `spreadsheet.worker.ts` 资源定位、文件引擎懒加载和预览尺寸复用                                                                                                            |
| `lib/resume-import`、`resume-checks`、`resume-preparation`                                                                                                        | 导入的解析映射与文件提取分离。优化的版面读取、检查目标与 DOM 提取走适配器，纯规则只收字段值。校对请求与响应校验分离。准备度拆证据、存储和提示                                                                     | `resumeHtmlToText` 使用 DOMParser。先查公开指南静态闭包，给服务器和浏览器提供兼容输入，禁止把浏览器解析带到 Node 渲染入口                                                                                        |
| `lib/ats`、`schema/ats`、`lib/jd-variant`、`lib/supabase/resume/{ats,utils,variant}`                                                                              | 优化模型负责评估、结果归一化、证据和副本变更。`utils.ts` 实际负责 ATS 持久化字段。云端与离线适配器共用纯变更规则                                                                                                  | `store/jd-variant/generate` 的取消、状态和已确认写入分开。`components/{ai-rewrite,jd-variant}` 属优化操作，不能因名称归给聊天助手                                                                                |
| `lib/ai/{agent,tools,knowledge,skills}`、`lib/supabase/ai`                                                                                                        | 助手内保留 context、messages、evidence、reading、agent-loop。`flows/assistant/tools` 按岗位、简历、版本和其他能力绑定。技能资源、加载器、展示与运行策略分开                                                       | `store/assistant` 分 preferences、sessions、slices。只有实际启动时注册工具。同步调整 Vite 对内置 Markdown 的排除规则与资源 glob                                                                                  |
| `lib/llm`、`lib/supabase/quota`、`store/ai-quota`                                                                                                                 | model 拆独立 JSON 解析、模型流适配、使用量接收及错误。优化提示词由优化维护。配额展示与升级弹窗留外层                                                                                                              | 传入捕获身份和应用预留回执的函数。不得把 SDK、账本或模型请求带入纯解析                                                                                                                                           |
| `lib/auth`、`lib/supabase/{user,client,pagination,github-stars,edge-functions}`                                                                                   | 身份模块持有账户资料和回调。实例绑定移宿主，分页归传输能力，星标归 `app/integrations`。保留 Edge 地区选择入口                                                                                                     | 登录和恢复分支不等待工作台卡片。`store/user` 不再成为内层隐式依赖。星标动效只接收状态                                                                                                                            |
| `lib/{crop-image,pdf-document,dialog-focus,get-strict-context,highlighter,load-component,preload-component,merge-classes,motion-drag,popper-animation,safe-html}` | 依次归 media、a11y、react、code、loading、styles、motion-behaviors、html 对应职责。`src/utils` 的日期、异常和庆祝动效保留具体实现入口                                                                             | 样式、类名编译和预载映射同行。`editor-media.test.ts` 涉及裁图、照片校验与拖拽，拆到各自测试                                                                                                                      |

**防止将 features 改个名字继续堆放**。279 项候选中，66 项归模块、196 项按任务进入 `flows/<责任单元>/<任务>`、17 项进入宿主。`flows` 只处理场景绑定和跨域任务。禁止在其根新增 `common`、`shared` 或总导出。原有结构可延用的例子包括评论线程面板、输入和选区，以及创建向导步骤。

**组件和钩子**。`components` 446 项中 286 项候选改路径。`ui` 的 shadcn 入口、`animate-ui` 通用实现、异步占位、通用动效保留。Tiptap 的图标、节点、原语、控件和行为归 `components/rich-text`，业务上传与工具栏组合放编辑流程。`layout`、`page-skeletons`、`route-skeleton` 归宿主，骨架只读轻量布局参数，不导入完整业务页。`hooks` 的 31 项含测试按 viewport、timing、refs、a11y、loading、rendering 和业务消费者归组。通用侧栏从宿主接收偏好，不能反向导入 `app/layout`。

**状态**。`store` 133 项中 31 项候选改路径。用户、配额、更新记录、引导、升级弹窗可以保留小型状态文件，超过职责范围再按 slice 组织。大 store 只装配、选择、订阅和把用例结果转成状态。与其他域交互时注入最小能力，不能经跨 store 的 `getState()` 串联写入。

## 4. Edge、SQL、脚本、测试与资源

| 位置                                                                                             | 内部处理                                                                                                                                               | 保持不变                                                                                               |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `supabase/functions/resume-comments`                                                             | 29 个直接代码文件。分 bootstrap、access、threads、collaboration、transport，入口、主处理和共用类型留根                                                 | 访问范围、匿名凭据、版本与冲突语义、锁顺序、事件格式                                                   |
| `llm-proxy`                                                                                      | 17 项。分 files、protocol、response、settlement，保留主控制流程                                                                                        | 文件作用域、超时余量、响应流、结算与释放语义                                                           |
| `experience-sources`、`resume-share`                                                             | 材料分 protocol、storage、application。分享分 reader、owner、transport                                                                                 | 函数名、调用参数、公开和所有者权限、地域配置                                                           |
| `shared`                                                                                         | 六个跨端入口保留精确路径。评论核心内分 sections、projection、anchors。仅服务端使用的按 http、auth、monitor、experience、review、privacy、submission 分 | Deno 显式扩展名、私有依赖不可经协议泄漏。submission-file 测试与命令同行                                |
| `job-profile`、`job-submissions`、`resume-import`、`backend-ops-monitor`、`github-stars-refresh` | 维持各自入口，分别核对岗位、投递、导入、运维、星标的调用方                                                                                             | 不合成统一函数。部署和环境变量契约不变                                                                 |
| `supabase/migrations`、`tests/database`、`config.toml`、`templates`                              | 99 个历史迁移原文冻结，10 个库内测试文件含分拆段保持执行次序。66 项邮件资源按模板维护                                                                  | 禁止重排历史账本或为文件重构更改数据模型。邮件修改源头，生成产物不手改                                 |
| `scripts/vite` 候选                                                                              | compile-class-rules、compress-automerge、resume-fonts。保留 `scripts/workspace` 的 chunks、icons、opening                                              | Vite 导入、虚拟模块、资源 URL、编译器路径条件、HTML 和预载。避免与被忽略的产物目录 build 混同          |
| `scripts/seo`、`public-pages`、`search-monitor`                                                  | build-seo、check-seo、seo-config、seo-audit 归 seo。静态渲染保留 public-pages，search-report 归 search-monitor                                         | package 命令、CI、搜索监测工作流、manifest 键、公开路径与报告样式                                      |
| `scripts/email`、`deployment`、`templates`、`fonts`                                              | build-email-templates、build-file-view-config、两个模板素材脚本、subset-homepage-fonts 分别归位                                                        | 检查 `import.meta.url`、Python 根路径、模板图、邮件、字体、配置输出。涉及上传的命令仅做离线替身验证    |
| `scripts/architecture`、`tests`                                                                  | 前者保留源码解析和边界检测。125 项跨域测试与支持资源按 browser、contracts、integration、smoke、database、frontend-coverage、support 维护               | 275 项 `__SPEC__` 目录内文件含 fixture，不能把测试数量与文件数量等同。单元测试就近，跨层契约明确双方   |
| `src/home`、`src/guides`、`styles`、`public`                                                     | 首页与指南保持轻入口。指南已有 catalog、examples、layout、optimization、templates、tools、writing，分离静态渲染与增强脚本                              | 公开路径、字体许可证、样式加载顺序、站点地图和无 JS 正文                                               |
| 其他 1,117 项                                                                                    | docs 524、public 84、.github 86、.agents 295、.impeccable 98、.codex 3、.vscode 3、仓库根 24                                                           | 只登记路径与必要联动，不读取私有环境内容。历史记录与工具资源不跟迁。更新当前约定、运行手册和工作流引用 |

## 5. 每个迁移单元留下什么

创建实施记录时，按一项业务能力记录当前与新路径、拆分出的次要职责、受影响入口、不可变业务断言、依赖变化、临时例外和移除批次。记录验证命令、输入数据、产物、审查状态与回退点。按旧路径搜索 import、export、require、动态表达式、`vi.mock`、`new URL`、Worker、样式、测试数据、路径正则、脚本与工作流。历史设计内的旧路径可以保留并标明版本。

主路径变更与权限、数据库结构、缓存键迁移、协议重试策略、功能优化分开提交。遇到当前实现已有行为和设计预期冲突，先保留可复现证据并单列产品决策。禁止借移动文件悄悄改变行为。
