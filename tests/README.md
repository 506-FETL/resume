# 本地回归

## 新测试放在哪里

先找决定结果的模块。只涉及这个模块时，测试跟着实现放，使用同名的 `__SPEC__/<文件名>.test.ts(x)`。几个实现共同完成一个行为时，放在最近的业务目录。页面只在自己的目录里引用私有实现，遵守现有页面边界。

| 验证对象                       | 位置与示例                                                                                                                                                   | 执行入口                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| 领域规则与用例                 | [分享发布与版本校准](../src/modules/share/application/__SPEC__/release.test.ts)、[岗位关联](../src/modules/tracker/application/__SPEC__/job-context.test.ts) | `pnpm test src/modules/share/application src/modules/tracker/application` |
| 前端函数、状态、Hook 和组件    | [简历预览缓存](../src/modules/template/flows/preview/__SPEC__/preview-cache-state.test.ts)                                                                   | `pnpm test src/modules/template/flows/preview`                            |
| 服务端处理器                   | [工作台启动](../server/workspace-start/__SPEC__/handler.test.ts)                                                                                             | `pnpm test server/workspace-start`                                        |
| 跨模块协作                     | [导入时的会话、取消和回退](integration/resume-import/organize.test.ts)                                                                                       | `pnpm test tests/integration`                                             |
| 前后端字段、工程和部署约定     | [导入字段](contracts/edge/resume-import.test.ts)、[架构契约](contracts/engineering/architecture.test.ts)                                                     | `pnpm test tests/contracts`                                               |
| 正式页面的用户操作             | [我的简历](browser/library/library-gallery.spec.ts)                                                                                                          | `pnpm test:e2e tests/browser/library/`                                    |
| 依赖浏览器的独立页面或接口协作 | [恢复与备份](browser/integration/history/restore.spec.ts)、[离线报告](browser/integration/search-monitor/search-report.spec.ts)                              | `pnpm test:e2e tests/browser/integration/`                                |
| 构建后的入口、资源和 SEO       | [缩略图与放大预览加载](smoke/library/library-loading.spec.ts)                                                                                                | 构建后运行 `pnpm test:smoke tests/smoke/library/`                         |
| 事务、权限、并发与回滚         | [数据库入口](database/run.mjs)                                                                                                                               | 专用空库下运行 `pnpm test:db`                                             |

### 写法与复用

- 按[模块职责](../docs/architecture.md)选测试边界。`domain` 使用明确输入和固定时间。`application` 传入内存实现，覆盖成功、失败、重试上限与部分成功。`adapters` 在协议边界模拟网络、存储或 SDK，检查字段、错误映射和事务。用例测试不需要引入应用启动入口。
- `store` 单独验证请求代次、失效和迟到回执。`flows` 验证跨域绑定、订阅和清理。比如分享创建失败时，先在用例层验证保留已建历史版本，再在状态层核对切换账户后不会写回旧结果。
- 标题描述触发条件与可观察的结果。同一规则的多组输入用参数化，独立的失败原因分开写。组件优先按角色、名称和标签操作。用可控的响应或状态断言等待加载，结束后恢复时钟、全局替身和订阅。
- Vitest 默认使用 Node。需要 DOM 的文件首行写 `// @vitest-environment jsdom`。模块测试保留在对应 `__SPEC__`，跨模块测试放在 `integration/<业务>`，契约放在 `contracts/<领域>`。测试和辅助文件不计入业务覆盖率。
- 单个规格的准备代码留在本文件。同一业务复用的放在对应目录。多个浏览器业务共用的页面与数据放在 [browser/fixtures](browser/fixtures/)。开发和生产包都需要的[网络拦截](support/playwright/network.ts)、[登录](support/playwright/auth.ts)、[模板响应](support/playwright/template.ts)和[示例简历](support/playwright/editor-example.ts)放在共享目录。按需登录，生产包测试不引用开发套件。
- 例如预览字体，模块测试验证字形选择，页面测试验证重试和回焦，生产包测试检查缩略图阶段没有下载简历字体、放大后开始准备字形。三处分别保护不同故障。
- 临时核对脚本、清单和验收产物放在已忽略的 `tests/.cache/`。移动规格要同时检查类型收集、固定脚本、CI 文件过滤条件、测试页 URL 和动态导入。对比迁移前后的完整标题、参数和次数，再跑真实用例。

### 为什么浏览器测试里有 HTML 和 TSX

- `routes`、`journeys`、`editor`、`drafts` 和 `*-flow` 从应用路由操作真实页面。编辑器用真实 IndexedDB 保存。手机 PDF 用例从编辑器进入预览，在 `print()` 返回后读取打印副本，检查返回编辑时的清理和再次导出的内容。真机验收还要查看系统打印预览，保存后重新打开 PDF，核对首尾页和中文正文。
- [助手测试页](browser/fixtures/assistant/assistant.html)和同目录的 `assistant.tsx` 单独挂载确认卡和画布记录。`assistant`、`cloud`、`create`、`restore` 用例通过这个入口调用正式工具、编辑器和保存逻辑，模拟写入失败、冲突或回执丢失。历史版本页面用例也借它准备初始快照。这里没有调用真实模型或线上数据库。
- [候选测试页](browser/fixtures/options/options.html)和同目录的 `options.tsx` 把分享和求职跟进的候选组件放在同一页，验证共享请求、失效和重试。两个正式弹层会限制外部交互，不能同时操作。

[助手页](browser/fixtures/assistant/actions.ts)的账户读取是异步的。首次打开用 `openAssistant`，已配置网络的独立入口和刷新后用 `waitForAssistant`。浏览器可将元素 ID 暴露为同名的窗口属性，挂载节点与测试接口须分别命名。等待实际方法可调用后再操作，避免把 DOM 元素当成测试接口。

## 前端覆盖率

安装 Chromium 后运行 `pnpm test:coverage:frontend`。本地依次执行 Vitest 和 Chromium 开发服务回归，合并输出前端覆盖率报告（不再设全仓 95% 强阻断门槛，避免为凑行覆盖率维护死代码测试）。只排查 Vitest 时可用 `pnpm test:coverage`，它保留各关键模块已有的行与分支门槛。

CI 并行运行 Vitest 和两组 Chromium 用例，每组用 3 个进程。覆盖率作业读取本次运行的单测报告、两个分片的脚本和命中记录，再按与本地相同的规则汇总。缺少分片、分片为空或用例重复都会失败。WebKit 独立使用开发服务，只有生产包冒烟测试需要先等构建产物。

| 查看内容                       | 报告路径                                  |
| ------------------------------ | ----------------------------------------- |
| 前端合并报告                   | `coverage/frontend/index.html`            |
| 分文件行、语句、函数和分支汇总 | `coverage/frontend/coverage-summary.json` |
| 回溯源码位置与执行次数         | `coverage/frontend/coverage-final.json`   |
| 单独的 Vitest 报告             | `coverage/index.html`                     |

- 统计 `src` 下的 TS、TSX 和 MJS 可执行代码，包括一次都没有导入的文件。排除类型声明与 `__SPEC__` 测试目录。助手和跟进的页面、业务代码均计入。原有浏览器回归继续运行。
- [浏览器夹具](support/playwright/test.ts)只在汇总命令中开启 Chromium 的 CDP 采集。记录默认测试页，独立弹窗和手动新建的页面不额外采集。WebKit、生产包冒烟和数据库回归单独验收。
- [汇总脚本](frontend-coverage/report.mjs)核对浏览器源码映射中的内容，按原文件和唯一源码位置对齐。相同代码只算一次，无法唯一匹配的浏览器命中不会提高覆盖率。95% 仅供对照，分支、函数和语句另行报告。
- 每次汇总使用独立临时目录。下次运行覆盖率命令会重建 `coverage/`，需保留报告时先另存。跑浏览器测试时保持 4176 端口空闲。

## 运行方式

- Edge 用例独立于 Vitest。和 CI 一样，执行 `deno test --no-config --no-lock --node-modules-dir=none supabase/functions` 自动发现函数目录下的测试。用合成文件和隔离的服务替身检查投递文件类型、经历上传重试、分享设置修订冲突与评论授权，不访问线上项目。

- Node.js 24、仓库指定的 pnpm 和 `pnpm install --frozen-lockfile`。`pnpm test` 与兼容入口 `pnpm test:unit` 都跑全量 Vitest，`pnpm test:architecture` 检查页面边界、静态循环、跨端引用、公开入口和分包映射。`pnpm test:coverage` 使用 V8，HTML 报告在 coverage 目录。`pnpm check` 还包含格式、类型和生产构建。
- `pnpm exec playwright install chromium` 后运行 `pnpm test:e2e`，由 Playwright 在 4176 启动专用服务。浏览器只访问本地测试站点。编辑器使用真实 IndexedDB，云端访问使用隔离数据和可控的延迟、错误及回执。运行 `pnpm build && pnpm test:smoke` 检查 4177 的生产包。CI 的 `smoke-and-webkit` 下载前置构建的 `dist/` 运行冒烟测试，再用开发服务执行 WebKit 核心流程。本机安装 WebKit 后可用 `pnpm test:e2e --browser=webkit tests/browser/journeys/journeys.spec.ts tests/browser/library/drafts.spec.ts` 复现。
- 数据库测试使用一次性空库，覆盖权限、过期写入、回执、两表回滚和并发。分享并发用例需要本机空的 resume_p0 和可创建数据库的测试管理员，在同一隔离实例新建临时库、应用迁移、以两条已登录连接重叠写入，结束后只清理本轮临时库。绝不要指定业务库。每轮使用新的容器，测试后停止本轮容器。此命令不涉及已链接的 Supabase 项目。

```bash
docker run --rm -d --name gresume-test-db -e POSTGRES_DB=resume_p0 -e POSTGRES_PASSWORD=local_test -p 127.0.0.1:56491:5432 postgres:17
docker exec gresume-test-db pg_isready -U postgres -d resume_p0
P0_DATABASE_URL=postgresql://postgres:local_test@127.0.0.1:56491/resume_p0 pnpm test:db
docker stop gresume-test-db
```

浏览器合成账户不能替代真实邮件回调、双端实时同步和远端权限验收。发布前按[自托管指南](../docs/self-hosting.md)使用独立测试账户检查这些链路。

## 本地耗时与异常

需要排查时，在当前站点控制台运行 `sessionStorage.setItem('gresume:diagnostics', '1')` 后刷新。复现后用 `window.gresumeDiagnostics()` 读取本页最新 100 条样本。`request` 是 Supabase 返回响应头的耗时，`save` 是云端简历事务到校验回执的耗时，`lcp` 是浏览器报告的候选值。渲染、脚本、入口和未处理的 Promise 异常仅记类型。无 URL、文本、身份或错误栈，不发送到外部。运行 `sessionStorage.removeItem('gresume:diagnostics')` 后刷新关闭。刷新也会清空样本。

## Office 预览

PR 中的 `office-preview` 作业安装完整工作区依赖，用与部署相同的文件规则打包函数。测试从独立解压目录加载入口、字体和 WASM，读回 DOCX、XLSX 导出 PDF 的中文正文，验证匿名和无权响应，再请求 PNG 与指定工作表。输入由测试生成，不读取用户文件。

本机已安装完整工作区依赖时，可在独立目录安装构建器并复验。

```bash
office_tools=$(mktemp -d)
npm install --prefix "$office_tools" --ignore-scripts --no-audit --no-fund @vercel/node@33.0.0 @vercel/build-utils@15.6.0
OFFICE_BUILDER_ROOT="$office_tools" node --test tests/office/preview.test.mjs
```

`tests/office/verify-preview.mjs` 只用于有合成下载服务的独立 Preview。将地址设为 `OFFICE_PREVIEW_ORIGIN`，通过标准输入传入临时测试值。不要传入实际项目的登录令牌或使用生产库。

## 生产发布门禁

执行 `node --test tests/deployment/*.test.mjs`，使用模拟的 GitHub、Vercel 和 Supabase 响应检查发布顺序、故障拦截和恢复。SQL 测试核对注释、函数签名、新对象授权与旧权限保护。版本测试检查巡检失败后的跨提交补发、标签冲突、错误脱敏和回执丢失。执行 `pnpm format:check` 可核对当前仓库的生成结果。完整迁移重放只在隔离环境执行，设置 MIGRATION_BASE 为 Git 基线 SHA 后可验证新增迁移对旧数据的影响。生产配置、域名核对和失败恢复见[生产发布与恢复](../docs/production-deployment.md)。
