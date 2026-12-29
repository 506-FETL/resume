# 项目目录与依赖边界

先找谁决定业务结果，再找谁把数据和界面接起来。以下前端路径均相对于 `src/`。本轮的[领域设计](archive/superpowers/2026-Q4/specs/2026-12-22-ddd-design.md)、[迁移表](archive/superpowers/2026-Q4/specs/2026-12-22-ddd-files.csv)和[验收标准](archive/superpowers/2026-Q4/specs/2026-12-22-ddd-acceptance.md)记录了调整依据和需要保护的行为。

## 新代码放在哪里

| 要新增的行为                                       | 落点                                      | 依赖约束                                                                                                                                   |
| -------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 领域之间交换的数据、字段、命令和结果               | `modules/<领域>/contracts/`               | 只保留必要的字段和纯协议。不能引入页面类型、DOM、SDK、状态实例或注册逻辑                                                                   |
| 无外部读写的业务规则                               | `modules/<领域>/domain/`                  | 使用本域契约和纯函数。时间、随机值和外部结果由调用方传入                                                                                   |
| 一个领域内的查询或命令                             | `modules/<领域>/application/`             | 在使用处声明需要的函数接口。依赖规则和契约，不直接创建数据库连接、订阅 React 或读取全局 store                                              |
| HTTP、Supabase、IndexedDB、Automerge 或文件读写    | `modules/<领域>/adapters/`                | 处理协议转换、外部结果校验和错误映射。不能引用页面、流程、全局 store 或其他领域的私有实现                                                  |
| 同一领域复用的展示                                 | `modules/<领域>/ui/`                      | 接受数据与动作。禁止从组件直接写表或读取另一个领域的 store                                                                                 |
| 无须额外装配的具名读写、订阅或文件操作             | `modules/<领域>/public/`                  | 只提供宿主需要的操作，适配器内部的表、游标和客户端留在原实现。业务模块之间仍然只引用契约。                                                 |
| 将业务用例与读写实现绑定                           | `composition/<领域>/<能力>`               | 只在所属域绑定适配器，通过具名入口组合其他领域的能力。业务模块不能引用装配层。                                                             |
| 一项用户任务要协调多个领域、绑定当前账户或安装监听 | `flows/<领域>/<任务>/`                    | 在这里调用装配好的操作、转换跨域输入、安排加载和清理。禁止反向由业务模块或 store 引用流程                                                  |
| 跨页面的状态、选择器和请求代次                     | `store/<业务>/`                           | 由 Zustand 管理状态和切片。通过注入的用例处理读写。不要跨域直接读取另一个 store 的私有切片                                                 |
| 路由准备、访问策略、应用外壳                       | `routes/`、`app/`                         | 路由按需加载页面、准备数据和取消过期访问。外壳、骨架、运行时绑定属于应用。业务规则留在模块里                                               |
| 一个页面内的交互                                   | `pages/<页面>/`                           | 按 [history 页面结构](../src/pages/history/)组织。页面共享状态放页面 store，子树状态用 Context，临时输入留在组件。其他页面不能导入私有实现 |
| 通用控件、技术钩子和通用算法                       | `components/`、`hooks/`、`lib/`、`utils/` | 保持业务无关。例子包括 `components/ui/`、`hooks/rendering/`、`lib/data/` 和 `lib/transport/supabase/`                                      |

按实际职责建子目录。只需要一个契约的能力可直接从 `contracts/` 开始。模块内直接引用实现，`index.ts(x)` 只组合或导出。对外提供具体文件入口，避免通过总出口加载全部工具、模板或编辑器。类型引用、动态导入与转导出也遵守边界。

例如，分享创建时需要确认岗位仍绑定当前简历。[创建用例](../src/modules/share/application/create-release.ts)声明所需的岗位字段和发布动作，[发布流程](../src/flows/share/publication/create.ts)传入岗位查询、历史版本固化和链接写入能力。[分享状态](../src/store/share/state.ts)只接收已绑定的端口，[流程入口](../src/flows/share/store.ts)保留按需导入。修改密码激活失败后的清理规则，可以直接向用例传入内存实现，独立于浏览器与数据库验证。

## 按业务定位

| 要修改的行为         | 规则和数据                                                                                                                                                                                 | 流程与入口                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 工作台首开与简历库   | `modules/workspace/contracts/dashboard-query.ts` 约定字段和排序。`modules/library/` 管列表用例和缓存。分页、搜索与离线索引由 `modules/resume/public/catalog.ts` 和 `offline-reads.ts` 提供 | `app/runtime/supabase.ts` 按需接入 `flows/workspace/start/`。`store/resume-library/` 按列表、条目、选择和操作组织。`pages/index/`、`pages/resume/` 各自展示                                    |
| 创建、导入和离线迁移 | `modules/creation/` 负责创建输入和用例。`modules/import/` 分离提取、解析和映射。`modules/resume/adapters/indexeddb/` 处理本地记录                                                          | `flows/resume/creation/`、`flows/resume/first-open/`、`flows/resume/offline-transfer/` 分别组织向导、首次打开和迁移                                                                            |
| 简历编辑、保存与协作 | `modules/resume/` 维护字段、快照、保存队列、回执与历史。Automerge 操作在 `adapters/automerge/document/operations/`。`modules/collaboration/` 负责协作接入                                  | `routes/resume/editor/` 准备编辑器，`store/resume/` 持有当前文档，`flows/editor/` 与 `flows/collaboration/` 连接编辑和协作                                                                     |
| 模板、预览和打印     | `modules/template/` 维护模板绑定、定义、正文投影、分页和渲染。`store/resume-template/` 管目录与资源                                                                                        | `flows/template/preview/` 管缓存和预览准备。工作台与简历库的缩略图用系统字体，放大、编辑和打印按需准备正式字体，缓存分开                                                                       |
| 求职跟进与岗位定制   | `modules/tracker/domain/process/` 管阶段转换。`modules/tracker/application/` 管岗位查询、绑定和跟进读写。`modules/optimization/domain/` 管检查与副本变更规则                               | `routes/tracker/` 解析链接，`flows/tracker/job-context.ts` 装配岗位用例，`store/tracker/` 管账户范围和选择。`flows/optimization/` 组织生成与准备                                               |
| 分享与审阅           | `modules/share/` 管用途、来源、状态、发布与回读。`modules/review/contracts/` 维护锚点和线程协议，`ui/anchors/` 处理 DOM，`application/cache/` 维护游标与失效                               | `flows/share/publication/` 装配保存快照、模板、脱敏和评论校准。`flows/review/sync/` 订阅工作稿，`flows/review/threads/` 管线程交互。管理页和匿名阅读分别走 `routes/share/manage.ts`、`view.ts` |
| 材料、助手与模型     | `modules/experience/` 管材料与原件，`modules/assistant/application/agent/` 管运行循环和工具协议，`modules/model/` 管模型请求能力                                                           | `flows/experience/` 组织上传和预览，`flows/model/` 绑定调用，`flows/assistant/tools/register.ts` 在启动助手时注册工具，普通读取不经过注册入口                                                  |
| 登录与账户           | `modules/identity/` 管账户能力，`store/user.ts` 保存身份与账户代次                                                                                                                         | `routes/account/` 维护登录入口对应的页面信息，`flows/identity/` 和 `app/layout/workspace/account/` 分别维护认证交互和工作台账户入口                                                            |

维护简历库时，可按用户操作定位决定结果的地方。

| 想调整的行为                               | 从哪里改                                                         | 还要核对什么                                                                                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 刷新时保留“开始写第一份简历”               | [整库为空的判断](../src/store/resume-library/selection/empty.ts) | [首开](../src/routes/workspace/first-resume.ts)要确认匿名身份和允许显示模板。[正式页](../src/pages/resume/components/library-page/index.tsx)核对当前账户。搜索无结果不能当作整库为空。                                                             |
| 改“设为准备简历”和“继续编辑”的关联失败提示 | [岗位准备](../src/pages/resume/hooks/use-job-preparation.ts)     | [卡片](../src/pages/resume/components/resume-card/index.tsx)共用一条队列。关联时核对执行当时的原绑定，只有最后一次有效的编辑请求可以跳转。打开编辑器失败有单独的提示。                                                                             |
| 改未分页列表的本地和云端排列               | [列表合并](../src/store/resume-library/listing/resume-list.ts)   | 初载和外部删除在同一处读回，分别检查请求号、订阅与通知。[手动同步](../src/flows/resume/offline-transfer/sync.ts)按账户和代次判断。[新增与编辑](../src/store/resume-library/actions/resume-changes.ts)单独处理。                                    |
| 改已上传但清理未确认的提示                 | [同步任务](../src/flows/resume/offline-transfer/sync.ts)         | 逐份回执同时决定行内提示、整批警告、移除和刷新。[本地迁移](../src/modules/resume/adapters/indexeddb/storage/transfer.ts)确认清理后才切换当前稿。[目标预留](../src/modules/optimization/adapters/preparation/offline-transfer.ts)决定重试能否写入。 |

[岗位任务](../src/store/jd-variant/generate/task-state.ts)按账户代次接收副本回执，实际保存后才通知简历库。[结果操作](../src/flows/optimization/components/jd-variant/components/generator-dialog/footer/index.tsx)用副本编号判定本机稿。跨岗位查看云端结果也可能无法绑定。维护成本与验证结果见[第二阶段复盘](postmortems/2026-12-29-library-closure.md)。

[编辑信息](../src/pages/resume/components/edit-resume-dialog/index.tsx)按保存回执更新，卡片移出当前页时编辑仍可继续。[本地备份](../src/modules/resume/public/backup.ts)在浏览器内完成。还原成功却未能打开时，[创建窗口](../src/flows/resume/creation/hooks/use-creation-flow/flow.ts)提示查看已保存的副本。[同步弹窗](../src/flows/resume/offline-transfer/index.tsx)记住本次勾选的编号，刷新不能代替用户增选。换号、同步中断、岗位副本重试和末页消失的处理见[简历库复验记录](postmortems/2026-12-27-library-cohesion-resolution.md)。

读写分开维护。写入采用实际回执，只让受影响的记录、列表和统计失效。缓存按资源区分账户代次、目标、条件、来源和实际版本。分享与跟进的候选页由 `flows/resume/options/pages.ts` 统一安装订阅。切换账户后，迟到响应不得恢复上一个账户的记录。跟进的账户范围和用户的 `accountRevision` 保留各自的变化条件。

## 从业务动作判断修改位置

先问一笔操作由谁识别、哪一步算成功、断线后靠什么核实。聚合边界按必须一起成立的事实划分。一次界面操作可以经过多个聚合，后一步失败时保留前一步已经提交的结果。

| 业务对象与标识                         | 不变量和决定者                                                                                                                                                                        | 写入与恢复                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 岗位流程，按账户和岗位识别             | [流程规则](../src/modules/tracker/domain/process/workflow.ts)判定普通变更、留档或显式恢复。已到达阶段用历史证据判断，不能从顺序补出跳过的阶段。                                       | [投递会话](../src/modules/tracker/application/commands/submission-session.ts)固定命令。[岗位事务](../supabase/migrations/20261223051000_tracker_workflow_integrity.sql)按所见流程修订写入。首次投递与自动推进一起提交，原件更正另用操作号和材料修订。系统活动不能按笔记改删。                                                                                                          |
| 简历创建，按账户范围和操作号识别       | [创建用例](../src/modules/creation/application/submit.ts)判断能否释放操作号。模板、内容来源和保存位置在重试时沿用原选择。                                                             | [创建流程](../src/flows/resume/creation/submit.ts)先保存草稿，再创建、关联岗位、清理草稿。[创建草稿](../src/modules/creation/public/drafts.ts)记录提交、待绑定和待清理。恢复只查原简历，按草稿修订清理。优化域维护检查证据，不决定创建进度。                                                                                                                                           |
| 一次分享创建，按账户和操作号识别       | [创建状态](../src/modules/share/application/creation-recovery.ts)限定每一步可用的数据。[恢复用例](../src/modules/share/application/publication-recovery.ts)核实服务端回执和用户选择。 | 冻结和发布分别随业务写入更新同一条回执。再次提交先核实，已建或已删除只供确认，未发布的冻结稿由用户选择。                                                                                                                                                                                                                                                                               |
| 分享链接，按所有者和链接 ID 识别       | [链接规则](../src/modules/share/domain/link.ts)约束归档、设密与修改。发布新版本不改变链接身份。                                                                                       | [管理用例](../src/modules/share/application/manage-link.ts)根据返回值或回读决定能否更新本地状态。[设置修订](../supabase/migrations/20261223050000_share_settings_revision.sql)随配置、归档和换版变化。访客计数不影响设置。首次激活和取消还要匹配原操作。[旧待设密标记](../supabase/migrations/20261223104000_legacy_password_intent.sql)只有用户尝试启用时才交给数据库，交接后仍停用。 |
| 离线简历，按文档与编辑会话识别         | [正文合并](../src/modules/resume/domain/offline-document.ts)比较编辑前、本次提交和事务内最新内容。条目按身份合并，照片和模板各自整体处理。                                            | [保存队列](../src/modules/resume/application/save-queue.ts)遇到冲突停止自动重试。未写入的草稿只在当前页面会话保留。                                                                                                                                                                                                                                                                    |
| 简历库与历史版本，分别按简历和版本识别 | [元数据规则](../src/modules/resume/domain/metadata.ts)只提交有差异的字段及其原值。岗位归属由数据源核对。                                                                              | [云端写入](../supabase/migrations/20261223061000_resume_metadata_edits.sql)与[本地编辑](../src/modules/resume/adapters/indexeddb/mutations.ts)在各自事务内核对，返回已保存的值。                                                                                                                                                                                                       |
| 职业档案，按来源、版本及引用目标识别   | 上传负责版本，改名负责名称，关联负责特定目标引用的版本。助手把明确选用的附件及原关联放入发送队列。                                                                                    | [资料事务](../supabase/migrations/20261223060000_experience_write_intent.sql)按来源检验原关联。[首次上传](../supabase/migrations/20261223092100_experience_upload_reservations.sql)可以共享在途对象，各请求仍独立核实。换版按原修订提交，只处理明确提出的改名。                                                                                                                        |
| 评论，按讨论范围、线程与评论识别       | [编辑依据](../src/modules/review/domain/comment-edit.ts)保留原修订和原文。收到实时变更后，用户先核对再继续编辑。                                                                      | [线程视图](../src/modules/review/ui/store/create-store/thread-view.ts)把临时修改叠加在已确认数据上。失败只撤销本次变动。                                                                                                                                                                                                                                                               |
| 助手消息，按会话、消息及工具调用识别   | [消息保存](../src/pages/assistant/runtime/message-persistence.ts)明确区分工具片段与整条回答。恢复时只核对记录，不重跑工具。                                                           | [消息事务](../supabase/migrations/20261223062000_assistant_message_edits.sql)核对原片段或整条原消息。采用云端记录不撤销已执行的业务动作。                                                                                                                                                                                                                                              |
| 助手撤销、重做与重生成                 | [简历栏目](../src/modules/resume/domain/section-change.ts)负责比较已见字段、目标值和当前值。[会话分支](../src/modules/assistant/domain/message-branch.ts)按消息身份和修订确定范围。   | [撤销用例](../src/modules/assistant/application/run/change-history.ts)先确认正文，再更新工具记录。[分支事务](../supabase/migrations/20261223092000_assistant_source_versions.sql)先核对原回执，新操作再逐一核对显式来源及其版本，最后替换消息。                                                                                                                                        |
| 简历删除与历史恢复                     | [简历库](../src/modules/library/application/commands.ts)汇总各目标的实际结果。[历史恢复](../src/modules/resume/application/restore-version.ts)从所选冻结记录取正文。                  | [删除](../supabase/migrations/20261223070000_confirmed_resume_deletion.sql)复核关联影响。[恢复](../supabase/migrations/20261223072000_restore_resume_version.sql)把备份、协作文档、当前正文、历史及回执绑定到同一提交。[保存与核实](../supabase/migrations/20261223091000_history_write_receipts.sql)使用原操作号，确认后不再写一遍。                                                  |
| 档案换版及重试                         | [上传结果](../src/modules/experience/domain/upload-attempt.ts)区分结果未知、回执缺失和换版冲突。                                                                                      | [档案修订](../supabase/migrations/20261223074000_experience_revision.sql)随实际选择推进。即使重新选中旧文件也需新确认。                                                                                                                                                                                                                                                                |
| 岗位材料                               | [登记当前稿](../supabase/migrations/20261223090000_submission_source_revision.sql)绑定首次提交的修订。岗位决定要移除的投递记录。                                                      | [岗位删除事务](../supabase/migrations/20261223075000_confirmed_tracker_deletion.sql)登记待清理路径，Edge 只处理已无引用的登记项，回查无进展时停止，下次进入跟进页可接续。                                                                                                                                                                                                              |
| 账号资料                               | Auth 维护姓名和头像，应用按打开表单时的账户和原值提交。                                                                                                                               | [账号投影](../supabase/migrations/20261223082000_profile_projection.sql)同事务更新。                                                                                                                                                                                                                                                                                                   |
| 优化进度                               | 简历决定正文是否采纳，报告只记录清单状态和采纳结果。                                                                                                                                  | [联合提交](../supabase/migrations/20261223102000_ats_adoption.sql)同时更新云端正文与报告。报告锁超时后仍能核实原建议时登记[补记依据](../supabase/migrations/20261223093000_ats_progress_receipts.sql)，由用户确认补记。                                                                                                                                                                |

[业务复审与恢复记录](archive/superpowers/2026-Q4/plans/2026-12-23-business-recovery.md)列出各入口的确认条件、重试范围和未验证行为。发布时先更新数据库及对应的 Edge 函数，前端直接调用当前协议。历史资料的格式转换、实际提交结果的核实仍由各自领域负责。

时间也有业务含义。跟进日期按用户本地日历，停留阈值按连续时长。简历投影按 UTC 参考日，历史展示沿用记录的参考日。表单转换和格式化放在界面，不在每个页面另定阈值。具体反例见[业务验收表](archive/superpowers/2026-Q4/specs/2026-12-23-domain-decisions-review.md)、[聚合写入复审](archive/superpowers/2026-Q4/specs/2026-12-23-aggregate-write-integrity-review.md)、[写入冲突复审](archive/superpowers/2026-Q4/specs/2026-12-23-write-conflicts-review.md)和[删除与恢复复审](archive/superpowers/2026-Q4/specs/2026-12-23-destructive-intent-review.md)。

## 启动、构建与运行环境

- `main.tsx` 分流公开入口与工作台。`workspace-app.tsx` 和 `App.tsx` 加载工作台并处理访问。公开首页与指南静态渲染不能同步引入工作台、编辑器、WASM 或工具注册。`guides/entries.ts`、`render.tsx`、`navigation.ts` 分别管理构建入口、静态渲染和导航。页面增强脚本由 `guides/layout/client-entries.ts` 单独登记。
- 仓库根目录的 `scripts/` 按任务维护。构建插件放 `vite/`，工作台分包和启动资源放 `workspace/`，公开页与 SEO 分别放 `public-pages/` 和 `seo/`，搜索巡检放 `search-monitor/`。模板、字体、邮件和部署分别用 `templates/`、`fonts/`、`email/`、`deployment/`。依赖图和页面边界规则放 `architecture/`，临时验收文件放 `tests/.cache/`。
- Node 部署入口放 `api/`，处理器分别放 `server/workspace-start/` 和 `server/experience-file-view/`。Node 从前端只复用 [摘要查询协议](../src/modules/workspace/contracts/dashboard-query.ts) 和 [文件格式协议](../src/modules/experience/contracts/office-format.mjs)。保留运行环境能直接解析的扩展名。
- Edge 函数从 `supabase/functions/<函数>/index.ts` 启动。函数之间只经 `shared/` 复用，不引用其他函数的私有处理器。浏览器只允许引用[验收表 X](archive/superpowers/2026-Q4/specs/2026-12-22-ddd-acceptance.md)登记的超时、材料、导入、锚点和脱敏入口。检查传递依赖，避免把服务端鉴权或凭据带入浏览器。已执行的 SQL 迁移保持原文。

## 修改后如何验证

[迁移执行记录](archive/superpowers/2026-Q4/plans/2026-12-22-ddd.md)按旧路径列出实际位置、调用方与例外。新增领域代码时同时检查[内核依赖规则](../scripts/architecture/domain-boundaries.ts)和[正反例](../tests/contracts/engineering/domain-boundaries.test.ts)。领域逻辑需要当前时间或新标识时，由调用者提供。页面只能通过命名查询和命令读写业务数据。

移动入口时同步检查动态导入、测试替身、相对资源、样式顺序、`scripts/workspace/chunks.ts`、构建清单键和 CI 文件过滤条件。静态依赖图无法证明浏览器实际下载了哪些资源，首开与首次操作要分别核对生产包。

| 检查                                     | 命令和观察点                                                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 模块和页面边界、静态循环、运行环境和分包 | `pnpm test:architecture`。新增规则应有能触发违规的反例                                                                        |
| 类型、格式和代码规范                     | `pnpm typecheck`、`pnpm format:check`                                                                                         |
| 全量前端覆盖率                           | `pnpm test:coverage:frontend` 合并 Vitest 与 Chromium。行覆盖率至少 95%，同时报告语句、分支和函数                             |
| 构建、公开内容和实际加载                 | `pnpm build`、`pnpm seo:check --local`、`pnpm test:smoke`。核对桌面工作台两份最近简历、手机现有列表、缩略图及放大后的字体请求 |
| 浏览器兼容性、Edge 与事务                | 按[测试说明](../tests/README.md)执行 WebKit、Deno 校验和隔离数据库回归。真实邮件、双端协作和线上权限需单独验收                |

单一领域或场景的测试放在实现附近的 `__SPEC__/`。跨边界、浏览器、生产包与数据库的验收放在 `tests/`。全量口径及两页交互暂缓范围见[覆盖率说明](../tests/README.md#前端覆盖率)。

## 变更一个跨域能力

1. 先确认写入方。工作稿、派生副本和历史版本由简历域写入。优化域提交改写计划，模板域提供定义。协作域创建连接并控制重连和释放，简历文档通过连接接口使用它。分享域负责发布与激活。查询侧不能凭预期值推算写入成功。
2. 消费方仅声明所需的参数、返回值与失败语义。另一个业务模块只能使用对方的 `contracts`。执行操作时由 [装配层](../src/composition) 传入具体函数，例如 [生成岗位副本](../src/composition/optimization/generate-variant.ts) 和 [简历打开](../src/composition/resume/document/open.ts)。同域可以直接复用实现。页面和 store 使用公开入口，不能直接导入适配器。
3. 先从[简历目录](../src/modules/resume/public/catalog.ts)选择分页、摘要等最小读取，避免透传 SQL 字段、游标和事务。岗位与分享保留[两种外键投影](../src/lib/transport/supabase/resume-relations.ts)。界面使用[账户状态](../src/modules/identity/public/account.ts)，读写时仍通过会话客户端核验归属。工作台通过[领域变更投影](../src/flows/workspace/project-changes.ts)决定刷新范围。
4. 不需要额外注入的读写能力，按用途从本域的 `modules/<领域>/public/` 具名提供。有跨域装配、共享实例或运行环境绑定时使用 `composition/<领域>/`。页面、流程和状态可以直接调用纯规则与应用用例。禁止经中转文件访问适配器、原始传输层或其他 Store。跨域装配可以消费已有公开操作，不能直接把对方的入口改名转出。
5. 执行 `pnpm test:architecture`。检查跨域私有依赖、契约反向引用、宿主环境、私有表、页面、状态和包含类型的依赖环。保留具名消费和可解析的动态路径。授权、事务和实际下载情况分别由数据库与浏览器回归确认。

## 如何审查契约与装配

沿一笔操作检查业务归属、提交点、读取依据和失败后能否安全重试。以分享为例，[管理页查询](../src/modules/share/public/management.ts)与[写操作](../src/modules/share/public/commands.ts)按加载时机分开。核对新的导入会让哪些调用方提前请求运行时代码。

修改已有规则时，可用 `pnpm review:architecture --impact src/modules/resume/domain/field-merge.ts` 回溯到页面、流程和 Store 等调用入口。每个入口只显示一条最短引用链，单列直接类型引用，标注动态导入。引用同一文件的入口可能调用不同函数，需继续检查实际调用、存储提交、数据库触发器和中断后的处理。

执行 `pnpm review:architecture` 查看外部领域、消费文件、通过该入口实际使用的符号、运行依赖和加载方式。用 `pnpm --silent review:architecture --json` 导出契约、两类公开入口与全图纯转导入口。用 `--details` 查询公开入口与跨域依赖的实际消费者、符号、行号，以及直接调用多个领域运行能力的页面、状态和流程文件。图外的构建脚本和 SSR 字符串入口仍需人工核查。排序只决定复审先后，不决定拆分。外部领域只统计 `modules` 和 `composition` 路径的其他领域，消费文件数还包含宿主和同域文件。

- 先写出调用方要完成的动作和维护者。表单结构、字段顺序、外观、快照分别使用简历对应契约。只有读取类型时使用 `import type`。引入一个校验器时，核对首屏的运行依赖。
- 把业务决定放进领域规则或应用用例，存储字段、协议翻译和请求失败语义留在适配器。装配负责选择具体实现，建立会话、订阅、缓存和延迟加载的边界。调用方直接消费已有契约。避免给其他装配再起一个转导出名字。
- 依赖由同时了解双方的调用方绑定。例如旧简历缺失模板时，由[模板装配](../src/composition/template/resume-history.ts)传入解析能力，简历域不反向依赖模板域。新入口不应要求先启动另一个页面或运行一次全局注册。
- 允许具名入口隔离私有适配器。检查移除后谁会碰到存储实现，合并会把哪些加载推到首屏，分离会不会产生重复缓存。只有通过这三项检查才决定去留。
- 修改时检查是否同时牵动多套独立规则、数据源和界面，是否遗漏取消、失败、重试和释放。共同维护一个事务、一组不变量或同一状态机的代码可以放在一起。短文件也可能泄漏实现，评审没有行数门槛。

[装配逐项复审表](archive/superpowers/2026-Q4/specs/2026-12-23-ddd-entrypoints.csv)记录旧入口、消费关系、当前去向和保留理由。它是迁移记录。当前依赖以源码和自动化边界检查为准。

[业务规则规格](archive/superpowers/2026-Q4/specs/2026-12-23-ddd-business-invariants-design.md)和[转导出清单](archive/superpowers/2026-Q4/specs/2026-12-23-ddd-forwarding.csv)记录本轮变更。[业务复审](archive/superpowers/2026-Q4/specs/2026-12-23-ddd-business-invariants-review.md)列出剩余边界和验证结果。
