# GResume 项目文件组织方案

**建议保留一个仓库，按业务归属放文件，按运行环境限制依赖。先验证边界，再逐个业务迁移。** 公开站点用 `guides` 试点，工作台用岗位版简历的变更规则试点。前者验证一个栏目能否独立维护，后者验证云端、离线和编辑界面能否共享规则，且底层无需加载界面。

本文处于方案评审阶段。全仓扫描和调研已完成，架构迁移未实施、未做迁移后验收。本轮三个缺陷的修复与回归测试独立交付，见[防回归清单第 73 节](../../../postmortems/data-and-boundaries.md#73-评论重试富文本链接与简历重置2026-12-22)。

[全仓扫描明细](2026-12-22-project-organization-inventory.md)包含根目录清单、前端依赖矩阵、各业务子目录的源码量与调用方、24 个平铺目录的逐项建议、同名路径、循环引用、跨端依赖和近 100 次提交的同改记录。评审时先读第 1、3、5、8 节，查具体文件时看第 4、6 节和扫描明细。

## 1. 现在最影响维护的地方

扫描基于 `d5f250ac` 加当时的本地改动，共 3,950 个文件。对 2,613 个 JS/TS 系列实现文件解析内部导入。前端有 2,011 个非测试源码文件，206,161 个物理行，包含助手和跟进页面。覆盖率统计按原约定单独排除这两页。文件数用于发现值得复查的目录，最终按变化原因判断。

| 现象                         | 当前证据                                                                                                       | 决策                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 找一个业务要先猜代码类型     | `guides` 直属 24 个源码，`hooks` 27 个，`lib` 26 个，`routes` 23 个。`guides/samples.ts` 还和 `samples/` 同名  | 从用户要改的栏目或流程进入目录，类型分组只在该业务内部有价值时出现                 |
| 数据层依赖界面               | `lib` 有 6 条静态引用指向 `components`，`store` 有 3 条。云端、离线写入都引用了组件目录里的 `apply-changes.ts` | 优先把纯规则移到共同依赖的位置。展示、传输、保存继续分别负责各自工作               |
| 目录名不能说明副作用         | `lib` 有 29 条静态引用指向 `store`，9 条指向 `features`。`store → features` 共 37 条，其中 31 条来自跟进模块   | 逐条区分纯计算、账户订阅、请求和动作编排。禁止新建纯模块反向读取应用单例           |
| 入口和实现互相引用           | 11 组前端静态文件环，均为 Tiptap 组件及自己的 `index.tsx`。另有 16 处文件与同名目录并存                        | 对外显式导出，内部直连具体实现。同名路径逐个确认，保留有用的兼容入口直至调用方迁完 |
| 移动源码会改变构建或运行行为 | 公开页有 5 个浏览器增强入口。`server` 静态引用 `src` 两次，前端有 23 条引用指向 Edge 源码，其中 8 条仅类型     | 把浏览器、静态渲染、Node、Edge 允许共用的入口写清楚。路径消费者与源码在同一批变更  |
| 大目录的风险差异很大         | `components/ui` 直属 63 个，`tiptap-icons` 35 个，`schema/resume/form` 15 个。它们各有稳定查找方式             | 保留控件、图标、一栏一份表单规则。按职责拆目录，避免为减少数量而增加导航层级       |

已有约束有效。前端静态图中没有其他层直接导入页面，跨层字面量动态页面导入集中在 `routes` 和应用入口。沿用[上次页面边界设计](2026-12-14-p1-architecture-design.md)、[验收记录](2026-12-14-p1-architecture-acceptance.md)和[测试就近约定](2026-12-22-test-organization-design.md)。先保护已经解决的问题。

## 2. 团队实践与适用条件

下面区分实际项目、工程师经验和工具文档。每行最后一列是针对 GResume 的选择。

| 参考                                                                                                                                                       | 具体做法                                                                                | 在本项目的取舍                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [微软 VS Code 源码组织](https://github.com/microsoft/vscode/blob/main/.github/instructions/source-code-organization.instructions.md)                       | 在模块层级之外，还规定 common、browser、node 等环境的依赖方向。工作台扩展有独立注册入口 | 分开纯规则、DOM、SSR 与平台代码。只在确实有多种运行环境的模块标注入口，省去全仓套同一组子目录                    |
| [Sentry 前端工程约定](https://github.com/getsentry/sentry/blob/master/static/AGENTS.md)                                                                    | 应用视图按产品区域组织，保留共用组件、状态和路由入口。推荐路由懒加载及测试就近放置      | 保持 `pages`、`routes`、`store` 和生成组件的位置，解决业务代码散落在通用目录的问题                               |
| [Elastic Kibana 插件结构](https://www.elastic.co/docs/extend/kibana/key-concepts/platform-architecture/anatomy-of-a-plugin)                                | 浏览器和服务端各有入口，双方可用的代码有单独公共入口                                    | 让工作台查询字段、文件格式、函数请求与响应协议可独立导入。现阶段用文件和依赖规则即可                             |
| [Shopify 的模块边界治理](https://shopify.engineering/enforcing-modularity-rails-apps-packwerk)                                                             | 在既有项目里记录历史违规，先限制新增，再逐步清理                                        | 借鉴增量约束方法，沿用现有 TypeScript 和 ESLint 工具。旧违规精确到调用方、目标和引用种类                         |
| [Kent C. Dodds 的就近原则](https://kentcdodds.com/blog/colocation) 与 [Angular 团队风格指南](https://angular.dev/style-guide)                              | 让共同变化的实现与测试靠近，按业务区域组织，避免全局杂项文件                            | 一个页面独用的 UI、状态、帮助函数与测试先放回页面。新增工具文件用行为命名，页面约定的薄 `utils.ts` 仍保留        |
| [Redux 官方风格指南](https://redux.js.org/style-guide) 与 [Feature-Sliced Design 分层](https://feature-sliced.design/docs/reference/layers)                | 状态逻辑按业务聚合，单页独用的实现可以留在页面，多处复用才值得提取                      | 继续用 Zustand。按实例寿命区分页面与应用，避免把每个按钮或表单都升级为全局 feature                               |
| [Bulletproof React 项目结构](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)                                          | 将功能内部实现收在本功能中，跨功能组合尽量由上层完成，谨慎使用聚合导出                  | 保留跨页共享的模板目录和简历候选等小能力。业务间只调用已声明的窄入口，禁用对方内部 store slice 和 UI 实现        |
| [FSD 的公共接口](https://feature-sliced.design/docs/reference/public-api) 与 [Vite 性能指南](https://vite.dev/guide/performance.html)                      | 公共接口用于隐藏实现，宽泛的重导出可能引起循环和额外的开发期解析与转换                  | 对外允许同一模块有多个小入口，分别服务于类型、查询、预览和编辑。内部直接引用文件。生产下载影响要查实际构建与网络 |
| [ESLint 的导入限制](https://eslint.org/docs/latest/rules/no-restricted-imports) 与 [Nx 的模块约束](https://nx.dev/docs/features/enforce-module-boundaries) | 静态导入限制和按项目属性限制依赖各有适用范围                                            | 当前仓库已有自定义页面规则。扩展它覆盖动态导入、类型和路径解析，暂不引入 Nx 或拆包                               |

**比较过的选择。** 仅按 `components/hooks/utils` 再分层，仍要求维护者跨多处修改同一需求。全量改成固定多层目录或多个包，会同时牵动文件路由、构建路径、部署发现与分包，当前也没有独立发版需求。推荐保留稳定入口，在模块内部按业务归组，先用真实依赖把纯代码和有副作用的代码分开。将来有独立消费者、发布节奏和兼容性责任时，再评估独立包。

## 3. 目标结构和新文件的归属

以下是目标职责图。带括号的路径表示一类目录。已有工作流、部署根和用户 URL 保持原位。新目录在有真实文件时才建立。

```text
src/
  main.tsx、workspace-app.tsx、App.tsx    启动、挂载、访问条件
  routes/                              路由策略、按需加载、进入与离开
  home/                                可由客户端接管的首页
  guides/                              静态指南、公开工具和栏目增强
  pages/<页面>/                         单页布局、私有交互和页面状态
  features/<业务>/                      跨页流程、可复用的业务界面
  store/<业务>/                         跨页共享的 Zustand 实例、队列和订阅
  lib/<领域>/                           纯规则、协议、解析和领域模型
  lib/supabase/<领域>/                  远端查询与写入适配
  lib/offline-resume-manager/           本地存储、索引和迁移
  components/                          基础控件、跨业务展示和应用外壳
  hooks/                               跨业务的 React 行为
  utils/                               保留旧入口，停止扩充通用总出口
  assets/、styles/                      由构建处理的全局资源
api/ → server/                          平台入口与服务端实现
supabase/                              独立函数、共享协议、迁移、邮件、数据库测试
scripts/                               构建、SEO、资源生成、工程检查
public/                                基于 URL 使用的资源
tests/                                 跨模块及需独立运行环境的测试
docs/                                  现行规则、决策记录、历史验收
```

### 3.1 放文件前先回答四个问题

1. **由谁启动？** 文件路由、Vercel、Supabase、Vite、Node 或 worker 直接找到的文件，先保留被发现的路径。开发服务器、SSR 和浏览器分别检查。
2. **谁会随它一起改？** 只有一个页面使用就留在该页。两个以上调用方共享同一业务语义时，先找最近的共同业务目录。相似 JSX 或同名字段不足以证明业务相同。
3. **谁拥有状态，何时释放？** 临时状态留组件，子树共享用 Context，本次访问结束应释放的状态放页面 store。跨路由缓存、账号上下文、持久化队列放应用 store。纯计算显式接收参数。
4. **外部需要什么？** 只公开消费者要使用的类型、函数或组件。若一个调用方只需解析或取数，让它直接依赖轻量入口。测试与实现同批移动。

| 新任务                       | 第一落点                                                                               | 需要共享时                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 工作台最近简历的手机展开方式 | `pages/index/components/recent-resume-card/`                                           | 正文读取与缩略图复用继续由 `features/resume-preview` 管     |
| 我的简历筛选交互             | `pages/resume/components/` 和页面 `store/`                                             | 列表查询缓存归 `store/resume-library`，搜索匹配规则归 `lib` |
| 新增简历栏目                 | `lib/schema/resume/form/` 定义数据，编辑交互在 `pages/resume/editor/components/forms/` | 纸面展示走既有模板渲染和分页约束，避免导入表单              |
| 新增岗位范例                 | 目标 `guides/catalog/samples/<类别>.ts`                                                | 有新交互才改 `guides/examples/`，入口和脚本由目录清单验证   |
| 简历评论失败后重试           | `features/resume-comments/store/` 和相关动作测试                                       | 账号切换、实时事件与服务端幂等分别验证                      |
| 新的跨端字段                 | 先找生产和消费两端现有契约                                                             | 仅共用纯定义与校验，身份、存储与平台请求各自实现            |

### 3.2 页面、命名与依赖规则

- 新建或重构页面遵循 [history 页面](../../../../src/pages/history/) 的仓库约定。使用 `components/`、`hooks/`、`const.ts`、`index.tsx`、`store.ts`、`types.ts` 和 `utils.ts`，大型 store 或工具按职责拆为同名目录。组件用 kebab-case 目录和 `index.tsx` 入口。页面级入口只装配或导出。现存简单路由如 `settings.tsx` 随实际需求处理。
- 其他模块按业务词命名，如 `apply-changes.ts`、`read-metadata.ts`。文件与同名目录同时存在时，先查实际解析和使用者。需要完整子模块时用该目录的 `index.ts(x)` 作唯一入口。保持 400 行上限，接近上限且已有多个变化原因时再按职责拆分。
- 同模块内部使用具体实现路径，外部只允许声明过的入口。举例，`link-popover.tsx` 内部从 `./use-link-popover` 读取钩子和类型，外部仍可从组件目录进入。禁止内部绕回自己的 `index`。按需加载、重试、样式和工具注册都是行为，迁移时逐项核对。
- 应用侧继续使用 `@/` 与局部相对引用。无项目配置的浏览器构建、Node 脚本和 Edge 各自遵守实际解析方式。不能把 Vite 别名当作跨端约定。

### 3.3 依赖边界与例外

| 发起方                         | 可以依赖                                            | 应阻止的新依赖                                                  |
| ------------------------------ | --------------------------------------------------- | --------------------------------------------------------------- |
| 应用入口、`routes`             | 轻量路由策略、会话、访问生命周期、动态加载页面      | 静态引入完整页面、表单、重型排版或编辑器                        |
| `pages/<页面>`                 | 本页实现、共享业务、应用状态、基础 UI、轻量导航接口 | 其他页面的私有文件，含类型与动态路径                            |
| `features/<业务>`              | 领域规则、适配器、应用状态、通用控件和钩子          | 页面、其他业务的内部实现。多流程组合放调用页或明确的上层流程    |
| `store/<业务>`                 | 纯领域规则、读写适配、明确的通知接口                | 页面、React 组件、UI 配置、其他模块内部的状态切片               |
| 纯领域逻辑、共享契约           | 数据类型、无副作用计算与校验                        | 组件、路由、账户单例、顶层网络、DOM 或平台私有代码              |
| 基础控件与通用 hooks           | 无业务语义的 UI 行为、样式和工具                    | 读账户、访问具体业务 store 或主动决定导航。应用外壳承担这些组合 |
| 公开目录与静态渲染             | 导航与内容数据、静态展示、可在 Node 运行的纯函数    | DOM 增强脚本、工作台会话、编辑器、WASM 初始化                   |
| 浏览器增强、worker、Node、Edge | 自己的环境适配与声明过的共享契约                    | 其他环境的初始化、私有服务处理器和密钥读取                      |

规则指目标状态。`lib/ai/agent/index.ts` 当前有注册工具的副作用，`features/tracker/account-scope.ts` 会读取用户状态，不能只按路径批量移动。将纯逻辑和调用它的适配器分离，再对已迁移目录执行严格检查。对现有业务组合如 `share → resume-options` 明确允许的入口，并要求单向调用。

## 4. 公开站点试点，覆盖 guides 的全部文件

[现有目录](../../../../src/guides/)一共 38 个文件，34 个源码和 4 个测试。新布局让维护者能从“范例搜索”“写作交互”或“模板预览”直接进入。`navigation.ts` 继续供首页使用，`entries.ts` 继续供生产静态构建使用，`render.tsx` 继续供开发服务器和生产渲染共用。根级留这 3 个源码入口。`features/feature-guides` 属于应用内引导，两者独立维护。

```text
guides/
  entries.ts                   生产静态构建出口
  render.tsx                   HTML、样式与脚本装配
  navigation.ts                首页和栏目共用的轻量路径
  catalog/                     范例、文章、模板和 PDF 观察数据
    samples/                   每类岗位素材与范例清单
  layout/                      页面注册、通用页框与纸张插图
  examples/                    范例目录、详情、链接和搜索
  writing/                     写作目录、文章、练习与预览
  optimization/                改稿示例和分步操作
  templates/                   模板目录、详情和大图
  tools/                       简历检查和 JD 匹配
  __SPEC__/                    跨栏目渲染契约
```

以下相对路径均以 `src/guides/` 为根。表中一行含多个文件时按名称对应。

| 现有路径                                                                           | 建议落点                                                                      | 理由与注意事项                                                                                       |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `entries.ts`、`render.tsx`、`navigation.ts`                                        | 原位                                                                          | 保持外部入口和轻量导航。导航文件不导入正文、React 或 DOM                                             |
| `content.tsx`                                                                      | `layout/pages.tsx`                                                            | 负责将内容清单与栏目视图组合成页面。保留标题、父栏目、顺序和路径                                     |
| `guide-body.tsx`、`stationery.tsx`                                                 | `layout/guide-body.tsx`、`layout/stationery.tsx`                              | 跨栏目通用页框和插图。同步更新字体子集扫描                                                           |
| `articles.ts`、`featured.ts`                                                       | `catalog/articles.ts`、`catalog/featured.ts`                                  | 让构建、链接校验、预览生成和栏目读取纯数据                                                           |
| `samples.ts`                                                                       | `catalog/samples/catalog.ts`                                                  | 将首份范例内容与关联逻辑分开，保留按主题、模板 ID 找不到关联时的报错。首份素材可随工程类素材一起维护 |
| `samples/{campus,engineering,management,operations,product}.ts`                    | `catalog/samples/` 下同名文件                                                 | 保留分类、slug 和展示顺序，消除文件与目录同名                                                        |
| `examples.tsx`、`resume-example.tsx`、`search.ts`                                  | `examples/directory.tsx`、`examples/detail.tsx`、`examples/search.ts`         | `SampleLinks` 另放 `examples/sample-links.tsx`，供详情、目录与写作使用，避免写作导入整份目录         |
| `writing.tsx`、`writing-preview.ts`                                                | `writing/directory.tsx`、`writing/article.tsx`、`writing/preview.ts`          | 分别承接 WritingDirectory、WritingGuide 和浏览器预览                                                 |
| `workshop.tsx`、`application-sheet.tsx`                                            | `writing/workshop.tsx`、`writing/application-sheet.tsx`                       | 写作练习独有，保留练习与表单关系                                                                     |
| `pdf-observations.ts`、`pdf-study.tsx`                                             | `catalog/pdf-observations.ts`、`writing/pdf-study.tsx`                        | 观察数据由模板详情和文章共用，研究展示只由写作页使用                                                 |
| `optimization.tsx`、`revision-sketches.tsx`、`revision-demo.ts`                    | `optimization/guide.tsx`、`optimization/sketches.tsx`、`optimization/demo.ts` | 改稿正文、插图、交互一起维护，交互仍单独构建                                                         |
| `templates.tsx`、`template-detail.tsx`、`template-viewer.ts`                       | `templates/directory.tsx`、`templates/detail.tsx`、`templates/viewer.ts`      | 共用列表独立为 `templates/list.tsx`，目录不经详情页取列表                                            |
| `tools/{analyze.ts,client.ts,examples.ts,findings.ts,pages.tsx}`                   | 保留                                                                          | 已经围绕一项能力归组。`client.ts` 顶层操作 DOM，只能用作浏览器入口                                   |
| `__SPEC__/navigation.test.tsx`                                                     | 分到 `examples`、`writing`、`optimization`、`templates` 各自的 `__SPEC__/`    | 四组用例分别覆盖搜索、预览、改稿和放大。保留输入法、触摸、键盘、重开与监听器清理断言                 |
| `__SPEC__/render-head.test.ts`、`tools/__SPEC__/{analyze.test.ts,client.test.tsx}` | 保留                                                                          | 前者检查整站的页头契约，后两者属于工具                                                               |

**迁移分两步。** 首先只改位置和引用，保留导出名字、内容、HTML 与注册顺序。然后独立拆出列表、写作视图和关联逻辑。`catalog` 只读轻量导航与纯数据。`layout/pages.tsx` 负责组合栏目，栏目不得反向导入页面注册表的运行时代码。首页只读轻量导航，`entries.ts` 仅用于 SSR。首页与指南共用的 `cover-marks` 先保留稳定路径，若继续扩展再提取无页面依赖的装饰组件。

**移动一个栏目必须同时检查下面五处。**

1. [Vite](../../../../vite.config.ts) 的 `guidePaths`、目录数据导入与 `ssrLoadModule`。开发路径集合与实际渲染路径逐项相等，不能只比较数量。
2. [生产静态构建](../../../../scripts/public-pages/render.mjs)和[开发脚本映射](../../../../src/guides/render.tsx)。保留 `public-tools`、`sample-search`、`writing-preview`、`revision-demo`、`template-viewer` 五个名称。两处路径都更新，可在后续单独提取一份不执行客户端代码的入口映射。独立浏览器构建使用 `configFile: false`，不能想当然依赖 `@/`。
3. [SEO 检查](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/scripts/seo-audit.mjs)、[模板预览生成](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/scripts/template-images.mjs)、[字体子集](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/scripts/subset-homepage-fonts.py)和 [SEO 构建](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/scripts/build-seo.mjs)。Node 直接读取的数据文件要保留可解析的扩展名。保留 `public/guides` 的资源 URL、模板版本、手写字形来源和 CSS 级联顺序。
4. 更新 `tests/smoke/seo/{seo.spec.ts,guide-links.ts,template-seo.spec.ts}`、`tests/smoke/public/guide-practice.spec.ts` 及就近测试。保留一份独立于新清单的迁移前 URL 基线，防止生产和测试同时丢页仍然通过。
5. 构建后比较路径、标题、canonical、站点地图、正文、内部链接、样式顺序和每页脚本。关脚本时正文仍可读，开脚本后五类交互分别验证。模板目录首屏不得因内联样式变化同时抢载整组缩略图，公开工具不能加载工作台或编辑器。

## 5. 工作台按业务链路调整

### 5.1 先处理有直接依赖证据的模块

| 业务及现有证据                                                                                                                        | 目标位置与职责                                                                                                                                                                                                | 必须保留的行为                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 岗位版简历。`components/jd-variant/utils/apply-changes.ts` 被云端和离线写入引用，生成流程还引用组件目录中的常量、可编辑视图和响应解析 | 首批只迁 `apply-changes.ts` 与就近测试到 `lib/jd-variant/`。下一批迁 `editable-view.ts`、`parse-response.ts` 和它们所需的纯类型。模型参数随提示词放 `lib/llm`，界面常量留 UI，`store/jd-variant` 继续编排生成 | 同一变更在云端与本地得到一致正文，保留字段身份和模板。错误不改原稿，生成副本流程、取消与超时不变           |
| 富文本。11 个组件均从本目录入口导回钩子                                                                                               | 从 `link-popover` 开始，内部改为相对导入钩子与类型。外部组件路径稳定。同类 10 组按相同原则处理，不改第三方生成目录布局                                                                                        | 新增的链接目标回归仍通过。选区、键盘、焦点、撤销、图片上传、协作富文本和工具栏样式不变                     |
| 经历文件。`lib/experience-sources/file-view/pdf.ts` 向上导入 `features/experience-sources/original-preview/pdf-engine.ts`             | 将唯一的引擎加载器置于 `lib/experience-sources/file-view/pdf-engine.ts`。阅读与预览共用它。预览布局、占位和错误提示留在 feature，按格式成组                                                                   | 保持 PDF 与 worker 的动态加载、并行读取、首次打开和失败重试。Office 格式识别保留 Node 可用入口             |
| 协作文档。`lib/automerge/document/manager.ts` 依赖 `hooks/collab/apply-write-ops`，富文本扩展依赖组件目录                             | 把不含 React 的操作计划和文档应用逻辑迁到 `lib/automerge/document/` 或其独立子模块。DOM 节点与 Tiptap 插件由编辑器适配层组装。保留 `hooks` 中的 React 订阅                                                    | 真实 Automerge 写入和序列化、协作只读、保存顺序、断连、迟到回执、重置和版本恢复                            |
| 跟进。`store/tracker → features/tracker` 存在 31 条静态引用，`lib/ai/tools` 与 Supabase 也消费相同规则                                | 先将 `workflow.ts` 和 `status.ts` 内的阶段、约束、转换及必要类型整理到 `lib/tracker/`。颜色和列展示留 feature。账号代次及订阅由 `store/tracker` 或更小的账号状态入口唯一持有。调用方显式传入账号条件          | 单一账户代次，A→B→A 迟到结果丢弃。公司、职位、投递记录、列表分页与统计一致。先核对每条引用，再决定迁移范围 |
| 分享与评论。`features/resume-comments` 有 91 个源码，面板和线程组件平铺，`store/resume/slices/sync.ts` 在保存后调用评论模块           | 保留现有 `anchors/api/store/hooks`，组件按 `threads/`、`composer/`、`selection/`、`panel/` 划分。快照锚点纯计算供发布与评论共用。用轻量文档保存通知入口隔开持久化和评论 UI                                    | 成功落库后再通知，不能提前广播。切换简历与版本时隔离评论，保留失败重试、访客隐私与权限复查                 |

### 5.2 高频页面和共享排版

- **入口、路由与应用外壳。** `main.tsx` 分流首页、认证回调和工作台，`workspace-app.tsx` 挂载工作台样式与路由，`App.tsx` 保留访问条件。`routes` 先保留策略、进入、离开及页面入口。将 `editor.ts`、`editor-opening.ts`、`editor-toolbar.tsx`、`load-editor.ts` 作为一组评估。`components/dashboard` 中的站点头部、侧栏和账号菜单供外壳使用，不能看到 dashboard 名称就移到首页。`components/ui/sidebar/mobile-sidebar/deferred.tsx` 的具体导航装配最终由外壳提供，保留延迟加载。
- **工作台与我的简历。** `pages/index` 和 `pages/resume` 保留页面交互。`pages/resume/store/visit.ts` 拥有进入、订阅和退出清理。`store/resume-library/library-cache.ts` 拥有缓存结构和索引，`library/cache.ts` 负责读取与复用，建议同目录分别命名 `cache-model.ts` 和 `load-cache.ts`。`features/resume-preview` 负责正文准备、预览缓存和字体策略，`components/resume` 负责纸面显示。保持 `features/first-resume/opening.tsx` 独立入口。
- **编辑器。** `pages/resume` 的 168 个源码中有 138 个位于 `editor`。按文档加载、表单、纸面定位、检查、协作、模板切换、导出维护。新增页面内部 TSX 放入路由排除的 `components/` 子树，纯 TS 动作随对应 hooks 或 store。先收拢同一流程的辅助文件，保留编辑器现有路由。`store/resume` 继续拥有当前文档，页面卸载不会创建第二条保存队列。
- **模板、分页与历史。** `lib/resume-template` 区分声明校验与资源获取。`features/template-catalog` 负责共用目录，`pages/template` 保留筛选和试用交互，`components/resume/pagination` 与 `runtime` 保持测量与展示契约。`pages/history` 保留页面结构，历史字段比较继续放在 `pages/history/compare.ts`，`features/history/layout.css` 保持为历史骨架可直接使用的轻量样式。缩略图使用系统字体，正式放大、编辑和导出使用指定字体。必须分开纸面缓存，继续共用相同版本正文。
- **优化与助手。** `pages/optimize` 的岗位描述工具按分析、对比、结果与生成弹层划分。`pages/assistant/hooks` 先按画布、会话、输入来源聚合。`use-chat-stream` 内部分准备、发送、读取和队列。`lib/ai/agent` 的上下文预算、证据、工具注册、运行循环分别维护。页面编排与模型运行之间使用显式参数，避免纯工具导入注册入口。保留工具授权、流结束、确认卡、取消与结算时机。当前方案不增加助手和跟进的页面交互测试。
- **账号、资料与其他页面。** 登录、注册、找回和重置密码保留独立路由，共用表单与会话回调各有归属。`profile`、`experience`、`share`、`changelog` 的页面状态只管理当次访问。`share/view` 和管理页各自保持入口。更新日志的 MDX 与读取 glob 一起校验。兜底页、简单设置页保留既有文件路由。

### 5.3 通用目录的准入

- `components/ui` 和 `animate-ui` 保留既有生成规则，业务封装放对应页面、feature 或应用外壳。`components/page-skeletons` 和 `route-skeleton` 是路由首屏的共享轻量依赖，不得导入完整业务页面。`components/tiptap-icons` 维持按图标访问。
- `hooks` 只继续收纳无具体业务语义的行为。`use-ai-quota`、`use-changelog-status`、`use-resolved-resume-template` 先找实际消费者，再分别归入配额、日志、模板业务。只有被一个页面使用的钩子留在页面。`use-reduced-motion` 有 266 条静态引用，优先保持路径。
- `lib/utils.ts` 只暴露 `cn`，有 259 条静态引用，也与 `lib/utils/` 同名。先把 `lib/utils/tool-icons.tsx` 迁到实际渲染图标的 UI 模块。`src/utils/{date,error,confetti}.ts` 分别评估时间、错误与动效，新增调用直达具体模块。禁止再向 `utils/index.ts` 聚合带浏览器副作用的代码。
- `lib/supabase/resume` 延续已有 `history/share/variant` 的组织。摘要与列表、模板绑定、投递相关查询逐组归位。读取层输出数据，账户状态、重试、并发和写后失效由调用流程管理。`lib/schema/resume/form` 保留字段分组。新增跨多个业务但无需 UI 的计算直接放具体领域，避免再建 `common`、`shared`、`helpers` 三个全局入口。

## 6. 服务端、工程与资料目录

| 范围                  | 方案                                                                                                                                                                                                              | 迁移时核对                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api/`、`server/`     | 平台入口只做请求和配置接线，真实处理逻辑留在 server。`server/workspace-start.ts` 与浏览器共用 `dashboard-query.ts`，文件查看处理器共用 `office-format.mjs`。先将这两个无副作用的文件列入允许清单                  | 保持 Node 可解析的路径与扩展名。用 Node 单独导入并执行契约测试，确保不会拉起 DOM、Supabase 浏览器客户端或用户状态                                    |
| `supabase/functions/` | 9 个函数目录各自保留入口。`shared` 只开放约定的协议和纯计算给浏览器。前端当前 23 条跨端引用中，22 条进入 shared，余下 1 条为 `store/jd-variant/generate/model-timeout.ts → llm-proxy/constants.ts`                | 只提取双方必须一致的超时约定，保留客户端与上游各自的余量。不要为一个常量导出整个函数。`shared` 内亦有鉴权等服务端代码，不能将目录整体放行            |
| 函数间复用            | `job-profile/index.ts → resume-import/core.ts`、`llm-proxy/file-upload.ts → experience-sources/constants.ts` 为两处私有跨函数引用。优先评估共享 `ImportError`、`readBoundedJson` 与存储桶标识，只有协议相同才提取 | 跨端修改单独评审。独立打包受影响函数并验证请求、响应和错误兼容。结构调整不附带上线                                                                   |
| 数据库、邮件          | `supabase/migrations` 的 99 个文件保持名称、顺序和历史内容，数据库断言留 `supabase/tests`。13 组邮件按各自源码维护，`scripts/build-email-templates.mjs` 负责生成                                                  | 保留脚本、CI、迁移账本和检查配置中的精确例外，避免把生成 HTML 当作源文件                                                                             |
| `scripts/`            | 保留 `build-seo.mjs`、`check-seo.mjs` 等命令入口。逐步按 `public-pages/`、`workspace/`、`architecture/` 收拢内部实现。`search-monitor/` 保留。字体、缩略图、邮件生成各自有明确源文件                              | 修改 `package.json`、Vite、CI 与脚本相互引用时同批核对。迁移 `search-monitor` 前检查 `tsconfig.node.json` 的 include                                 |
| 资源与样式            | `public/` 保持对外路径。`src/home/assets`、页面局部样式和图标随使用者维护，`src/styles` 保留真正全局的字体、变量与动效。生成文件改源头                                                                            | `scripts/build-seo.mjs` 按 manifest 键读取入口和字体。`scripts/workspace-chunks.ts` 依赖源码路径。更新映射并确认懒加载边界、包名、样式顺序和缓存命中 |
| 测试                  | 单测就近放 `__SPEC__`。跨模块行为进 `tests/integration`，规则和配置进 `tests/contracts`，真实浏览器流程进 `tests/browser`，生产包加载和 SEO 进 `tests/smoke`                                                      | 移动时同步测试、夹具、模拟路径、浏览器拦截、源映射、Vitest 的 7 个模块门槛与合并覆盖范围。`tests/support` 只放真正跨套件的基础能力                   |
| 文档                  | 保留 `docs/specs`、`plans` 的日期和历史链接。增加面向当前维护的 `docs/architecture.md` 索引，从 README 链接，按业务列出入口、所有者职责、验收命令和最近决策                                           | 现有 273 份规格、159 份计划无需整批改名。后续每批只更新当前入口与被影响的长期约束。历史验收保留当时口径                                              |
| 仓库配置与工具        | 保留根目录的包管理、构建、部署、TypeScript 配置和协作文件。`.github/workflows` 维护 CI 与搜索监测。技能、设计工具和编辑器目录按各自发现约定保留                                                                   | 不把工具托管文件计入应用架构问题。不移动凭证、生成缓存或依赖目录。不夹带仓库清理                                                                     |

### 构建路径是公开契约的一部分

- [页面生成配置](../../../../vite.config.ts)当前对 `index`、`resume`、`experience`、`changelog` 四个薄入口采用同步注册，其余按规则动态加载。`src/pages` 中随意增加 TSX 子目录会产生意外路由。迁移前后比较生成的完整路由表、同步入口、深链和 404。
- [页面边界规则](../../../../scripts/architecture/page-boundaries.mjs)按一级页面隔离，`routes`、`App.tsx` 和 `main.tsx` 具备按需接入权限。保留现有位置。`pages/resume/editor` 与简历库目前属于同一一级页面，可在后续增加它们之间的轻重依赖检查。
- [首屏生成](https://github.com/506-FETL/resume/blob/f21d3786d37e586ee6853186e5a749fabe4ee643/scripts/public-pages/first-resume.mjs)、[工作台分包](../../../../scripts/workspace/chunks.ts)和 [SEO 构建](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/scripts/build-seo.mjs)分别引用首份简历入口、手工分组和 manifest 键。重点核对 `src/home/index.tsx`、`src/workspace-app.tsx`、`src/pages/resume/store/visit.ts` 与 `src/features/first-resume/opening.tsx`。手工路径既可能在移动后构建失败，也可能静默失去分组。
- [Vitest 配置](../../../../vitest.config.ts)和 [浏览器覆盖汇总](../../../../tests/frontend-coverage/report.mjs)共同决定分母。迁移后按旧路径到新路径逐项对照发现清单和阈值。原助手和跟进页面例外不能随目录移动扩大，也不能把其他业务放进例外路径。

## 7. 让边界可以持续检查

**实施时先扩展现有规则和契约测试。** [现有测试](../../../../tests/contracts/engineering/architecture.test.ts)已经覆盖别名、相对路径、类型、导出、动态导入、require 和 glob 的一部分。建议新增以下检查，本文未改动检查脚本或 CI。

1. 一份规则表描述范围、允许的公开入口和运行环境。按实际文件解析相对路径、`@/`、目录入口和扩展名。静态与动态分别判定，纯类型不能用于读取私有页面。无法解析的计算型导入进入显式复核清单，保留分包失败后的动态重试。
2. 单文件规则阻止直接越界，完整依赖图检测间接引入和新增环。例如入口经转导出间接拉入编辑器，应通过图和构建验证。`import type` 不计入运行时环。全图检查与现有 `pnpm test:architecture` 接线，分别为允许和阻止的写法加最小正反例。
3. 旧问题精确记录为“源文件、目标文件、引用种类、原因、归属、清理批次”。禁止新增记录、扩大通配符或仅比较总数。迁移一处删除一处。对策未明确的旧依赖先报告，严格限制已清理的范围。
4. 对公开目录的 Node 导入、SSR 无 DOM、浏览器增强无工作台依赖、路由集合相等、入口映射完整、分包规则命中、测试发现和覆盖门槛分别写契约。开发检查和生产包检查各自保留。
5. 保留现有 400 行上限。多文件目录只提示职责混杂、同名解析或变更分散等问题。基础控件、图标、规则表和生成文件不按数量强切。

**每次评审只需回答五件事。** 本次修改归谁维护，是否引入新的跨模块依赖，状态何时创建和清理，入口与分包是否改变，测试和脚本是否一起更新。业务维护者负责行为与数据，入口维护者负责加载、路由和 SEO，工程维护者负责约束与测试收集。小团队可以由同一人承担多个职责。

## 8. 建议迁移顺序与验收

每一行都可以单独评审和回退。涉及不止一个业务时再按表内子项拆批。第一轮只建议做 0、1、2，等首批验证后再决定后续排序。各批不与功能改版、组件生成器升级或接口变更混合。

| 批次               | 范围与产出                                                                                                   | 通过条件                                                                                                          | 回退边界                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 0 记录基线         | 固定当前提交和本地改动，记录 URL、路由、manifest、入口依赖、样式、测试清单、覆盖率和违规明细。补充边界正反例 | 历史问题可复现，新增违规样本能被检测，正常路径通过。确认运行 CI 的隔离环境                                        | 只撤销新增检查，保留现有页面规则和测试                           |
| 1 公开站点         | 先迁范例搜索与测试，验证五个入口映射。再按第 4 节迁其余栏目、目录数据、页框。集中检查关联脚本                | 根级源码由 24 个归为 3 个稳定入口。迁移前后的公开 URL 集合、无 JS 正文、canonical、样式顺序一致，增强脚本逐页匹配 | 每次只撤回该栏目的文件与对应开发、生产映射。共享目录变更最后撤回 |
| 2 岗位版与组件循环 | 2A 迁变更规则并补云端和离线一致性检查。2B 先修一组 Tiptap 内部导入，再处理其余十组                           | 两处持久化不再引用组件变更工具。目标 11 组静态文件环清零，无新增环，外部组件入口不变                              | 各自回退规则路径或内部导入，对外 API 不变                        |
| 3 纯规则与业务流程 | 逐个处理 PDF 引擎、协作写入、跟进工作流、评论与分享，先拆纯规则再改调用方。独立安排助手上下文和工具入口      | 已迁移的纯模块不再依赖 React、路由或全局 store。读取、撤销、重试、失败恢复、账户隔离验证通过                      | 按每条业务链整体回退调用方与实现，禁止临时并存两份状态或保存队列 |
| 4 高频入口和页面   | 先整理编辑器内部、列表缓存与路由准备，再处理应用外壳和基础控件边界。每次只动一个进入路径                     | 四个同步薄入口、深链、移动导航、首屏脚本、字体与编辑交互均未退化。样式加载顺序一致                                | 路由、分包映射、首屏 HTML 和拦截路径同批回退                     |
| 5 跨端与工程       | 先保护共享协议，再独立评审跨函数依赖。脚本和文档索引单独维护                                                 | 浏览器无法导入服务端私有实现，Node 与 Edge 各自解析通过。没有修改历史迁移或线上路由。CI 清单完整                  | 每个协议或脚本独立回退，不改变数据库历史与部署状态               |

### 验收清单

- **所有批次。** 以 [CI 工作流](../../../../.github/workflows/ci.yml) 为准。使用隔离测试配置运行 `pnpm format:check`、`pnpm typecheck`、`pnpm test:architecture`、`pnpm build`、`pnpm seo:check --local`、`pnpm test:coverage:frontend` 和 `pnpm test:smoke`。构建时就要传入工作流中的测试地址与测试公钥，登录夹具依赖该项目名。数据库测试按 CI 在隔离的 `resume_p0` 运行，涉及浏览器兼容时追加既有 WebKit 回归。
- **发现完整性。** 对比 Vitest 与 Playwright 的发现清单。移动前后逐一映射测试和被测入口，解释每一个新增、删除或合并。既有 7 个专项门槛继续命中真实文件。全量前端合并行覆盖率保持至少 95%，同时报告语句、分支和函数。源文件变化后重新计算分母，禁止扩大忽略范围。
- **公开站点。** 当前本地 SEO 检查覆盖 50 个公开页面。比较完整路径集合、地图、抓取规则、应用入口与 404。验证首页接管和根路径认证回跳，逐页检查无脚本正文、五个客户端增强入口、移动端与桌面端键盘和触摸。
- **工作台与编辑。** 对照同一份数据、同一机器、迁移前后生产包，分别采集冷开和回访。检查真实请求和分包、正文可读、首次可输入及预览就绪。对照 767 和 768 像素的摘要与双预览，列表缩略图不加载简历字体，放大和编辑才加载。验证慢分包、失败重试、关闭重开、深链、切号、版本恢复、写后读回和离页取消。发现额外重型依赖或稳定变慢时停在当前批次排查。
- **跨端。** 验证纯模块可在目标环境单独加载。保留浏览器、Node、Edge 的独立构建，契约测试覆盖正常输入、非法输入、错误形状与权限。涉及模板渲染或 PDF 再按[模板维护手册](../../../resume-template-maintenance.md)核对默认模板、页底边界和多页导出。
- **记录。** 每批分别记录实施、验证和用户审查状态。保留移动清单、测试结果、分包差异、尚未处理的引用和回退范围。方案通过之后再写执行计划。

### 本次评审建议

先确认三项长期约定。其一，私有文件留在最小业务范围内，共用状态保持单一所有者。其二，纯规则、浏览器行为和服务端实现走不同入口。其三，目录整理按独立业务分批推进，新增违规受限，历史依赖逐步清理。当前无需改变路由框架、状态库、打包工具或部署模型。
