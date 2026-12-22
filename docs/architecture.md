# 项目目录与依赖边界

先找谁决定业务结果，再找谁把数据和界面接起来。以下前端路径均相对于 `src/`。本轮的[领域设计](superpowers/specs/2026-12-22-ddd-design.md)、[迁移表](superpowers/specs/2026-12-22-ddd-files.csv)和[验收标准](superpowers/specs/2026-12-22-ddd-acceptance.md)记录了调整依据和需要保护的行为。

## 新代码放在哪里

| 要新增的行为                                       | 落点                                      | 依赖约束                                                                                                                                   |
| -------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 领域之间交换的数据、字段、命令和结果               | `modules/<领域>/contracts/`               | 只保留必要的字段和纯协议。不能引入页面类型、DOM、SDK、状态实例或注册逻辑                                                                   |
| 无外部读写的业务规则                               | `modules/<领域>/domain/`                  | 使用本域契约和纯函数。时间、随机值和外部结果由调用方传入                                                                                   |
| 一个领域内的查询或命令                             | `modules/<领域>/application/`             | 在使用处声明需要的函数接口。依赖规则和契约，不直接创建数据库连接、订阅 React 或读取全局 store                                              |
| HTTP、Supabase、IndexedDB、Automerge 或文件读写    | `modules/<领域>/adapters/`                | 处理协议转换、外部结果校验和错误映射。不能引用页面、流程、全局 store 或其他领域的私有实现                                                  |
| 同一领域复用的展示                                 | `modules/<领域>/ui/`                      | 接受数据与动作。禁止从组件直接写表或读取另一个领域的 store                                                                                 |
| 一项用户任务要协调多个领域、绑定当前账户或安装监听 | `flows/<领域>/<任务>/`                    | 在这里传入具体依赖、转换跨域输入、安排加载和清理。禁止反向由业务模块或 store 引用流程                                                      |
| 跨页面的状态、选择器和请求代次                     | `store/<业务>/`                           | 由 Zustand 管理状态和切片。通过注入的用例处理读写。不要跨域直接读取另一个 store 的私有切片                                                 |
| 路由准备、访问策略、应用外壳                       | `routes/`、`app/`                         | 路由按需加载页面、准备数据和取消过期访问。外壳、骨架、运行时绑定属于应用。业务规则留在模块里                                               |
| 一个页面内的交互                                   | `pages/<页面>/`                           | 按 [history 页面结构](../src/pages/history/)组织。页面共享状态放页面 store，子树状态用 Context，临时输入留在组件。其他页面不能导入私有实现 |
| 通用控件、技术钩子和通用算法                       | `components/`、`hooks/`、`lib/`、`utils/` | 保持业务无关。例子包括 `components/ui/`、`hooks/rendering/`、`lib/data/` 和 `lib/transport/supabase/`                                      |

按实际职责建子目录。只需要一个契约的能力可直接从 `contracts/` 开始。模块内直接引用实现，`index.ts(x)` 只组合或导出。对外提供具体文件入口，避免通过总出口加载全部工具、模板或编辑器。类型引用、动态导入与转导出也遵守边界。

例如，分享创建时需要确认岗位仍绑定当前简历。[创建用例](../src/modules/share/application/create-release.ts)声明所需的岗位字段和发布动作，[发布流程](../src/flows/share/publication/create.ts)传入岗位查询、历史版本固化和链接写入能力。[分享状态](../src/store/share/state.ts)只接收已绑定的端口，[流程入口](../src/flows/share/store.ts)保留按需导入。修改密码激活失败后的清理规则，可以直接向用例传入内存实现，独立于浏览器与数据库验证。

## 按业务定位

| 要修改的行为         | 规则和数据                                                                                                                                                   | 流程与入口                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 工作台首开与简历库   | `modules/workspace/contracts/dashboard-query.ts` 约定字段和排序。`modules/library/` 管分页、搜索、离线索引和候选缓存                                         | `app/runtime/supabase.ts` 按需接入 `flows/workspace/start/`。`store/resume-library/` 按列表、条目、选择和操作组织。`pages/index/`、`pages/resume/` 各自展示                                    |
| 创建、导入和离线迁移 | `modules/creation/` 负责创建输入和用例。`modules/import/` 分离提取、解析和映射。`modules/resume/adapters/indexeddb/` 处理本地记录                            | `flows/resume/creation/`、`flows/resume/first-open/`、`flows/resume/offline-transfer/` 分别组织向导、首次打开和迁移                                                                            |
| 简历编辑、保存与协作 | `modules/resume/` 维护字段、快照、保存队列、回执与历史。Automerge 操作在 `adapters/automerge/document/operations/`。`modules/collaboration/` 负责协作接入    | `routes/resume/editor/` 准备编辑器，`store/resume/` 持有当前文档，`flows/editor/` 与 `flows/collaboration/` 连接编辑和协作                                                                     |
| 模板、预览和打印     | `modules/template/` 维护模板绑定、定义、正文投影、分页和渲染。`store/resume-template/` 管目录与资源                                                          | `flows/template/preview/` 管缓存和预览准备。工作台与简历库的缩略图用系统字体，放大、编辑和打印按需准备正式字体，缓存分开                                                                       |
| 求职跟进与岗位定制   | `modules/tracker/domain/process/` 管阶段转换。`modules/tracker/application/` 管岗位查询、绑定和跟进读写。`modules/optimization/domain/` 管检查与副本变更规则 | `routes/tracker/` 解析链接，`flows/tracker/job-context.ts` 装配岗位用例，`store/tracker/` 管账户范围和选择。`flows/optimization/` 组织生成与准备                                               |
| 分享与审阅           | `modules/share/` 管用途、来源、状态、发布与回读。`modules/review/contracts/` 维护锚点和线程协议，`ui/anchors/` 处理 DOM，`application/cache/` 维护游标与失效 | `flows/share/publication/` 装配保存快照、模板、脱敏和评论校准。`flows/review/sync/` 订阅工作稿，`flows/review/threads/` 管线程交互。管理页和匿名阅读分别走 `routes/share/manage.ts`、`view.ts` |
| 材料、助手与模型     | `modules/experience/` 管材料与原件，`modules/assistant/application/agent/` 管运行循环和工具协议，`modules/model/` 管模型请求能力                             | `flows/experience/` 组织上传和预览，`flows/model/` 绑定调用，`flows/assistant/tools/register.ts` 在启动助手时注册工具，普通读取不经过注册入口                                                  |
| 登录与账户           | `modules/identity/` 管账户能力，`store/user.ts` 保存身份与账户代次                                                                                           | `routes/account/` 维护登录入口对应的页面信息，`flows/identity/` 和 `app/layout/workspace/account/` 分别维护认证交互和工作台账户入口                                                            |

读写分开维护。写入采用实际回执，只让受影响的记录、列表和统计失效。缓存按资源区分账户代次、目标、条件、来源和实际版本。分享与跟进的候选页由 `flows/resume/options/pages.ts` 统一安装订阅。切换账户后，迟到响应不得恢复上一个账户的记录。跟进的账户范围和用户的 `accountRevision` 保留各自的变化条件。

## 启动、构建与运行环境

- `main.tsx` 分流公开入口与工作台。`workspace-app.tsx` 和 `App.tsx` 加载工作台并处理访问。公开首页与指南静态渲染不能同步引入工作台、编辑器、WASM 或工具注册。`guides/entries.ts`、`render.tsx`、`navigation.ts` 分别管理构建入口、静态渲染和导航。页面增强脚本由 `guides/layout/client-entries.ts` 单独登记。
- 仓库根目录的 `scripts/` 按任务维护。构建插件放 `vite/`，工作台分包和启动资源放 `workspace/`，公开页与 SEO 分别放 `public-pages/` 和 `seo/`，搜索巡检放 `search-monitor/`。模板、字体、邮件和部署分别用 `templates/`、`fonts/`、`email/`、`deployment/`。依赖图和页面边界规则放 `architecture/`，临时验收文件放 `tests/.cache/`。
- Node 部署入口放 `api/`，处理器分别放 `server/workspace-start/` 和 `server/experience-file-view/`。Node 从前端只复用 [摘要查询协议](../src/modules/workspace/contracts/dashboard-query.ts) 和 [文件格式协议](../src/modules/experience/contracts/office-format.mjs)。保留运行环境能直接解析的扩展名。
- Edge 函数从 `supabase/functions/<函数>/index.ts` 启动。函数之间只经 `shared/` 复用，不引用其他函数的私有处理器。浏览器只允许引用[验收表 X](superpowers/specs/2026-12-22-ddd-acceptance.md)登记的超时、材料、导入、锚点和脱敏入口。检查传递依赖，避免把服务端鉴权或凭据带入浏览器。已执行的 SQL 迁移保持原文。

## 修改后如何验证

[迁移执行记录](superpowers/plans/2026-12-22-ddd.md)按旧路径列出实际位置、调用方与例外。新增领域代码时同时检查[内核依赖规则](../scripts/architecture/domain-boundaries.ts)和[正反例](../tests/contracts/engineering/domain-boundaries.test.ts)。领域逻辑需要当前时间或新标识时，由调用者提供。页面只能通过命名查询和命令读写业务数据。

移动入口时同步检查动态导入、测试替身、相对资源、样式顺序、`scripts/workspace/chunks.ts`、构建清单键和 CI 文件过滤条件。静态依赖图无法证明浏览器实际下载了哪些资源，首开与首次操作要分别核对生产包。

| 检查                                     | 命令和观察点                                                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 模块和页面边界、静态循环、运行环境和分包 | `pnpm test:architecture`。新增规则应有能触发违规的反例                                                                        |
| 类型、格式和单文件行数                   | `pnpm typecheck`、`pnpm format:check`                                                                                         |
| 全量前端覆盖率                           | `pnpm test:coverage:frontend` 合并 Vitest 与 Chromium。行覆盖率至少 95%，同时报告语句、分支和函数                             |
| 构建、公开内容和实际加载                 | `pnpm build`、`pnpm seo:check --local`、`pnpm test:smoke`。核对桌面工作台两份最近简历、手机现有列表、缩略图及放大后的字体请求 |
| 浏览器兼容性、Edge 与事务                | 按[测试说明](../tests/README.md)执行 WebKit、Deno 校验和隔离数据库回归。真实邮件、双端协作和线上权限需单独验收                |

单一领域或场景的测试放在实现附近的 `__SPEC__/`。跨边界、浏览器、生产包与数据库的验收放在 `tests/`。全量口径及两页交互暂缓范围见[覆盖率说明](../tests/README.md#前端覆盖率)。
