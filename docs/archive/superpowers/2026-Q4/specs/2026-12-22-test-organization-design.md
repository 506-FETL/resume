# GResume 前端测试重构方案

**建议把模块测试放回被测代码所在的目录，用根级 `tests/` 维护跨模块行为、工程约定和需要独立环境的测试。** 沿用仓库已有的 `__SPEC__`，撤销 `tests/unit/` 这个默认收纳位置。开发浏览器和生产包测试各自按业务分组。

方案已确认。下文保留迁移前的诊断和批次划分，实施结果见[执行记录](../plans/2026-12-22-test-organization.md)，文件去向见[逐文件迁移清单](2026-12-22-test-organization-inventory.md)。

## 1. 当前最影响维护的三个问题

以 `d5f250ac` 的本地代码为准。用 Vitest 和 Playwright 的收集命令展开参数化用例，统计如下。数字表示发现的用例，不代表执行结果。

| 当前入口           |     文件 | 用例 | 观察                                                     |
| ------------------ | -------: | ---: | -------------------------------------------------------- |
| `src/**/__SPEC__/` |       19 |   68 | 已有模块就近维护的先例，例如创建向导、导入、编辑器和分享 |
| `tests/unit/`      |       44 |  229 | 从缓存算法到真实 SDK、ESLint 规则、部署文档都收在一起    |
| `tests/browser/`   |       47 |  211 | 正式路由流程、独立 HTML 测试页、网络应答和数据构造混放   |
| `tests/smoke/`     |       21 |  132 | 包括资源加载、交互、SEO 和离线报告，范围超出首屏冒烟     |
| `tests/database/`  | 独立入口 | 单列 | Node 测试运行器与专用 PostgreSQL，维持隔离               |

1. **从实现找不到测试。** 改 `preview-cache-state.ts` 要跨到 `tests/unit/resume-preview-cache.test.ts`。同样是导入逻辑，`organize` 已有就近测试，解析与映射却分散在根目录。用例按最近的责任模块归档，同一次重构就能一起移动。
2. **同一文件包含不同模块的回归。** `mobile-retention.test.ts` 的 6 条涉及缓存、离线索引、路由、助手和工作台。仅按“手机”分组，很难判断谁负责修复。相反，`page-preload.test.tsx` 验证两个页面入口与路由的交接，需要留在跨模块层。
3. **共享代码依赖方向不清。** 47 个浏览器规格里有 34 个直接导入 `./page`。这个文件同时负责网络、身份、助手页面和业务操作。另有 5 个生产包规格从 `../browser/` 导入代码，重命名开发测试目录也会影响生产包回归。

## 2. 成熟团队怎么组织和写测试

| 一手来源                                                                                                                                                                                                                       | 可核对的实践                                                                                           | 在 GResume 的应用                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| [Angular 风格指南](https://angular.dev/style-guide) 与 [Grafana 的 Button 测试](https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/Button/Button.test.tsx)                                        | Angular 明确建议单测与实现同目录。Grafana 把组件和测试并排放置，用角色、可访问名称和用户操作验证行为。 | 以模块为归属，文件名尽量能直接对应实现。表单和按钮优先从用户能操作的入口断言。     |
| [TanStack Query 的 useQuery](https://github.com/TanStack/query/blob/main/packages/react-query/src/useQuery.ts) 与 [对应测试](https://github.com/TanStack/query/blob/main/packages/react-query/src/__tests__/useQuery.test.tsx) | 在包内源码下设专用测试子目录，借助 Vitest、组件或 Hook 渲染及测试工具覆盖异步行为。                    | 多文件协作的功能可以统一放在模块内的测试子目录。沿用现有 `__SPEC__` 即可。         |
| [MUI Button 测试](https://github.com/mui/material-ui/blob/master/packages/mui-material/src/Button/Button.test.js) 与 [浏览器测试说明](https://github.com/mui/material-ui/blob/master/test/e2e/README.md)                       | 组件旁有行为测试。浏览器套件把专门渲染的界面与操作、断言分开。                                         | 将助手、候选列表、分页需要的独立页面与浏览器规格分开。真实排版和焦点用浏览器验证。 |
| [Grafana Playwright 配置](https://github.com/grafana/grafana/blob/main/playwright.config.ts) 与 [Next.js 贡献指南](https://github.com/vercel/next.js/blob/canary/contributing/core/testing.md)                                 | Grafana 单独组织 Playwright 套件。Next.js 区分开发、生产和跨环境验证，强调独立准备数据。               | 保留开发服务、生产构建和数据库的不同入口，按用例实际验证的环境选择一处执行。       |
| Google《软件工程》[测试范围与资源](https://abseil.io/resources/swe-book/html/ch11.html)和[单元测试](https://abseil.io/resources/swe-book/html/ch12.html)                                                                       | 测试的业务范围与运行成本是两个维度。以可观察行为划分用例。                                             | 先确定行为归属，再选能可靠复现的最轻环境。避免按文件数规定单测与端到端测试比例。   |

**为什么选模块内的 `__SPEC__`。** 直接在实现旁放 `foo.test.ts` 也便于查找，但当前 [Vitest 配置](../../../../../vitest.config.ts)不会收集这种路径，[Vite 配置](../../../../../vite.config.ts)的依赖扫描专门排除了 `__SPEC__`。统一使用现有约定，19 个文件可以保留，测试辅助组件也能继续避开页面路由扫描。若将来决定改为同级文件，需要在同一批调整收集、预构建和测试辅助文件的排除规则。两种命名长期并存会让新增用例重新分散。

另一种做法是把根目录镜像为 `tests/unit/src/...`。它可以缩小单个目录，但每次移动模块还得同步维护第二棵目录树，无法解决本次最主要的问题。

## 3. 新测试放在哪里

先问一个问题，哪段产品行为改了，这条测试就应该跟着改。导入了几个文件、使用了几个 mock，都不能单独决定归属。

| 要验证的内容                               | 建议目录                                     | 工具                                |
| ------------------------------------------ | -------------------------------------------- | ----------------------------------- |
| 单个模块的函数、状态、Hook、组件和内部协作 | `src/<最近的模块>/__SPEC__/*.test.ts(x)`     | Vitest，默认 Node，按需 jsdom       |
| 独立服务端处理器                           | `server/__SPEC__/*.test.ts`                  | Vitest Node，显式纳入收集与类型检查 |
| 两个独立模块交接或多个工具协作             | `tests/integration/<业务>/*.test.ts(x)`      | Vitest                              |
| 工程规则、文档与配置、前后端字段约定       | `tests/contracts/<领域>/*.test.ts`           | Vitest                              |
| 正式页面的操作流程                         | `tests/browser/<业务>/*.spec.ts`             | Playwright，开发服务 4176           |
| 需要真实浏览器、直接操作独立测试页         | `tests/browser/integration/<业务>/*.spec.ts` | Playwright，开发服务 4176           |
| 生产资源、入口 HTML、分包、字体与 SEO      | `tests/smoke/<业务>/*.spec.ts`               | Playwright，构建预览 4177           |
| 数据库事务、权限、并发与回滚               | `tests/database/`                            | 保留现有专用库和执行器              |

一个组件有自己的目录时，把测试放到组件目录下。几个实现共同提供一个功能时，放到它们最近的共同业务模块。禁止把 `src/__SPEC__` 变成新的总目录。跨页用例若要静态导入两个页面的私有入口，保留在根级集成测试，继续执行[页面边界规则](../../../../../scripts/architecture/page-boundaries.mjs)。

### 用简历预览划分测试职责

```text
src/features/resume-preview/
  preview-font.ts
  preview-cache-state.ts
  __SPEC__/
    preview-font.test.ts
    preview-cache-state.test.ts

tests/
  browser/
    workspace/workspace-revisit.spec.ts
    library/library-gallery.spec.ts
  smoke/
    library/library-loading.spec.ts
    editor/editor-fonts.spec.ts
```

- **模块内**验证隐藏栏目不触发预热、两种纸页共用同一份正文、退出账户后旧结果失效。通过可控制的 Promise 和时钟覆盖顺序变化。
- **真实页面**从工作台进入简历库、放大、关闭、再次打开。检查同版本读取次数、正确纸页和回焦。测试数据由独立页面准备时，仍按最终操作的正式页面归类。
- **生产包**在冷启动时记录实际字体文件请求，排除界面字体。放大或进入编辑器后检查原字体和排版。仅凭模拟 DOM 里的字体名称无法证明浏览器没有下载文件。

三层各有独立失败信号。目录迁移期间保留已有覆盖。后续如果两处断言只会发现同一种错误，再单独评审删除或下移。

## 4. 写法和共享代码

1. **围绕用户或调用方能观察到的结果命名。** 例如“放大失败后，原缩略图仍可用，重试无需重读正文”。准备、触发、断言分段。针对同一规则的多组输入用参数化，独立失败原因拆成不同用例。参考 [Testing Library 原则](https://testing-library.com/docs/guiding-principles/)。
2. **优先真实操作。** 组件测试优先 `userEvent.setup()`、`getByRole`、`getByLabelText`。浏览器使用可重试断言。对几何、打印副本和请求去重，可以检查稳定的 `data-*` 标记与请求计数。只有被测行为确实依赖底层事件时才直接派发事件。参考 [Grafana 测试指南](https://github.com/grafana/grafana/blob/main/contribute/style-guides/testing.md)、[user-event](https://testing-library.com/docs/user-event/intro/) 和 [Playwright 断言](https://playwright.dev/docs/test-assertions)。
3. **显式控制等待条件。** [模板目录键盘测试](../../../../../tests/browser/template/template-gallery.spec.ts)分别验证第二页已经到达、第二页仍挂起的情况。挂起时先断言第 12 张卡片获得焦点，再放行数据并按方向键，最后断言第 13 张获得焦点。用此模式覆盖旧请求迟到、取消、切账号和重试，避免靠固定睡眠猜测完成时机。
4. **隔离数据和外部依赖。** 每条用例独立构造账号、简历和响应，清理时钟、订阅、全局替身和存储。保留网络默认拦截与隔离地址。只模拟与当前行为无关的边界，避免把正在验证的缓存、状态或分页算法也换成替身。参考 [Playwright 最佳实践](https://playwright.dev/docs/best-practices)。
5. **按使用范围提取辅助代码。** 单文件内先用局部工厂，同业务多文件复用时就近放置。只有浏览器和生产包都需要的能力才提到 `tests/support/playwright/`。先拆网络、身份、模板和示例简历创建。启动和清理必须成对时再用 [Playwright fixtures](https://playwright.dev/docs/test-fixtures)。共用层不反向导入任何规格，也不默认登录所有测试。

沿用现有 Vitest、Testing Library、Playwright 和数据库工具。第一阶段不引入新框架、全局页面对象、统一模拟服务器或新的覆盖率比例要求。

## 5. 建议分批实施

每批可单独审查和回退。移动文件时先保留标题、断言、用例参数和模拟数据，行为改写单独提交。批次相互独立时也要先通过上一批的收集核对。

| 批次                    | 改动范围                                                                                                                                | 验收重点                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1. 小范围试点           | 移动 `preview-font`、`resume-preview-cache`、`option-pages`、`pagination-signature`、`tracker-workflow` 共 5 个文件。只调整名称与导入。 | 23 条逐一对应。源码内文件从 19 增至 24，根目录 unit 从 44 降至 39，Vitest 仍为 297 条。无需先改收集配置。 |
| 2. 建立边界并迁移整文件 | 先让新目录和旧 `tests/unit/` 同时被收集和检查，再移余下 20 个就近文件及 12 个集成、契约文件。                                           | 原 44 个中仅剩 7 个混合文件。架构命令、服务端类型、jsdom 和 7 个覆盖率门槛全部有效。                      |
| 3. 拆分混合用例         | 先拆 `read-cache`，再拆路由、历史版本、移动端状态、组件预加载、简历导入和映射。                                                         | 45 条原用例全部有去向，确认无残留后移除旧收集规则和文档入口。允许文件数变化。                             |
| 4. 整理浏览器与生产包   | 先消除生产包对 `browser/` 的辅助代码依赖，再以工作台、简历库为样板，按业务迁移规格。最后移动独立测试页。                                | 分组前后 211 和 132 条逐一对应。WebKit 原 9 条仍被选中。脚本、HTML、回焦和失败重试实跑。                  |
| 5. 单独评审测试层级     | 评估把离线 `search-report` 的 4 条移到浏览器集成层，拆分混合的历史和分享流程，逐项审查重复断言。                                        | 只迁移离线报告时应为 215 和 128 条。任何新增或合并另列差异，保留等价的失败检测能力。                      |

**首批范围建议只做第 1 批。** 它覆盖了刚改过的简历预览，也覆盖通用工具和业务状态。评审时可直接从源码找到测试，判断目录规则是否顺手，再开始扩大范围。

## 6. 配置与验收

### 迁移前先固定收集结果

在项目根目录运行以下命令。把 JSON 输出保存在已忽略的 `tests/.cache/`，迁移前后各保存一份。命令用于列出测试，完整回归另跑。下列 WebKit 命令使用迁移后的文件路径。参见 [Vitest 4 CLI](https://v4.vitest.dev/guide/cli) 与 [Playwright CLI](https://playwright.dev/docs/test-cli)。

```bash
pnpm exec vitest list --json
pnpm exec playwright test --config tests/playwright.config.ts --list --reporter=json
pnpm exec playwright test --config tests/smoke.config.ts --list --reporter=json
pnpm test:e2e --browser=webkit --list tests/browser/journeys/journeys.spec.ts tests/browser/library/drafts.spec.ts
```

核对时按“运行器、项目、原文件、完整用例标题、参数和出现次数”建立清单，依据迁移表替换路径。拆文件时对每一条旧标题记录目标。保留同名条目的次数，同时检查新增、消失、重复和跳过，不能只对总数。以实施时的最新分支重采基线，避免把其他人的正常新增判为异常。

### 必须同步检查的地方

| 位置                                                                                                                                           | 迁移时的动作                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Vitest](../../../../../vitest.config.ts)                                                                                                            | 第 2 批增收 `server/**/__SPEC__/**/*.test.ts`、`tests/{integration,contracts}/**/*.test.{ts,tsx}`，原有源码匹配保留。第 3 批结束时移除 unit 匹配。保留 setup、别名和模拟环境变量。使用 [Vitest 4 的收集配置](https://v4.vitest.dev/config/include) 和[文件级环境](https://v4.vitest.dev/guide/environment)。 |
| [应用类型](../../../../../tsconfig.app.json) 和 [测试类型](../../../../../tests/tsconfig.json)                                                             | `src` 继续由应用配置检查。测试配置显式纳入 `../server/**/__SPEC__/**/*`、新增根级目录与共享辅助代码，排除缓存。用 `tsc --listFilesOnly` 核对归属。当前 34 个文件用 jsdom，其中 21 个在 unit。保留首行标记，不按文件扩展名猜环境。                                                                            |
| [Vite](../../../../../vite.config.ts) 和 [ESLint](../../../../../eslint.config.js)                                                                         | 保留路由与预构建的排除项，以及 400 行和跨页约束。检查测试文件、夹具页、Vitest 与 Playwright 未进入生产模块或路由。遵守 [Vite 依赖扫描规则](https://vite.dev/config/dep-optimization-options)。                                                                                                               |
| [脚本](../../../../../package.json) 与 [CI](../../../../../.github/workflows/ci.yml)                                                                       | 同步更新 `test:architecture` 固定路径。保留 `pnpm test` 全量入口和 `test:unit` 原有行为。WebKit 改选 `tests/browser/journeys/journeys.spec.ts` 与 `tests/browser/library/drafts.spec.ts`，在迁移批次提前实跑定时任务的筛选条件。                                                                             |
| [浏览器入口](../../../../../tests/browser/fixtures/assistant/actions.ts)                                                                             | 10 个浏览器文件写有 `/tests/browser/` 路径。一起核对 HTML 与 TSX 的相对路径、运行时动态导入、`Window` 声明和网络拦截顺序。保留开发与生产的端口、服务和隔离设置。                                                                                                                                             |
| [回归说明](../../../../../tests/README.md)、[模板手册](../../../../resume-template-maintenance.md) 和[防回归清单](../../../../postmortems/README.md) | 统一永久单测、临时验收材料和脚本的归属。更新可执行示例与现行引用，旧验收记录按当时版本保留。                                                                                                                                                                                                                 |

### 放行与回退

- 每批跑迁移用例、全量 Vitest、类型、格式和 `pnpm test:coverage`，原 7 个文件的行及分支门槛不下调。对照同一批生产源码的覆盖明细，检查辅助文件是否计入。当前 [V8 覆盖口径](https://v4.vitest.dev/config/coverage)默认统计测试触达的文件，不能据此推算全仓覆盖率。
- 配置、夹具和目录切换时跑架构检查、隔离环境生产构建、`pnpm seo:check --local`、Chromium、生产包回归、WebKit 指定流程和专用数据库。保持现有 [CI 顺序](../../../../../.github/workflows/ci.yml)。`pnpm check` 仅覆盖其中一部分。
- 出现漏收、路径失效、覆盖门槛失效或测试代码进入生产包时，停止扩大迁移。修复本批，必要时整批回退文件和配置，不用跳过测试、放宽门槛或全局增加超时解决。
- 完成后，改一个模块时能从同一目录找到测试，改一个业务流程时能在对应套件下定位入口。记录试点前后本地单模块和全量命令耗时，目录优化本身不承诺提速。

## 7. 方案确认前的静态预检

已收集 Vitest 297 条、开发浏览器 211 条、生产包套件 132 条，并单独核对 WebKit 现有 9 条。针对 25 个整文件迁移候选，在内存中替换目标路径和相对导入，调用 ESLint 与 TypeScript 检查候选文件。24 个前端候选和 1 个服务端候选均未发现静态错误。服务端候选以显式加入测试类型项目的方式验证。

预检时未移动测试或修改配置。静态预检没有覆盖真实模块解析、文件级模拟、浏览器资源路径及实际部署产物，仍需按批次验证。
