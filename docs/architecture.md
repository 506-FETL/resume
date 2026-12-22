# 项目目录与依赖边界

先按要改的行为找入口，再沿数据流向下找实现。一个功能的规则、状态和界面可以分别维护。只有一个页面需要的实现留在页面内。

## 从哪里开始

| 要改的行为           | 入口和职责                                                                                                                                                                                             | 修改时一起看                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 首页、公开指南和 SEO | `src/home/` 与 `src/guides/`。指南的 `entries.ts`、`render.tsx` 和 `navigation.ts` 分别负责构建入口、静态渲染和导航。内容归入 `catalog`、`examples`、`writing`、`templates`、`optimization` 和 `tools` | `src/guides/layout/client-entries.ts`、`scripts/public-pages/` 与 `scripts/build-seo.mjs`。Node 渲染不启动浏览器增强脚本                    |
| 进入工作台           | `main.tsx` 分流入口，`workspace-app.tsx` 加载工作台，`App.tsx` 处理访问，`src/routes/` 负责准备和清理                                                                                                  | `components/layout/workspace/` 按头部、导航和账户组织。手机预热与首次打开共用 `components/ui/sidebar/mobile-sidebar/load.ts`                |
| 工作台和简历库       | `pages/index/` 和 `pages/resume/`。列表访问生命周期在 `pages/resume/store/visit.ts`，缓存结构和读取分别在 `store/resume-library/library/{cache-model,load-cache}.ts`                                   | `lib/supabase/resume/list/`、离线索引与 `features/resume-preview/`。缩略图和正式纸页分开缓存                                                |
| 编辑和协作           | `routes/editor/` 保留加载、打开状态和工具栏入口。`pages/resume/editor/hooks/` 按文档、纸面、协作、检查和模板分组                                                                                       | 只有 `store/resume/` 持有当前文档。写入计划在 `lib/automerge/document/operations/`。富文本节点定义可独立使用，编辑器负责装配 React 节点视图 |
| 岗位定制和优化       | `lib/jd-variant/` 提供云端与离线共用的变更规则。`store/jd-variant/` 编排生成。优化页的岗位描述工具按分析和比较分组                                                                                     | 改解析规则时检查副本、原稿、模板绑定与异常恢复                                                                                              |
| 跟进                 | `lib/tracker/` 管状态、阶段和转换，`features/tracker/` 管显示与订阅，`store/tracker/` 持有账户代次和公司缓存                                                                                           | `workflow-save/queries/` 处理分页与详情，`commands/` 处理写入。看板保留两个终态，漏斗沿用正向顺序                                           |
| 预览、分享和评论     | 经历文件按格式放入 `features/experience-sources/original-preview/`，共用加载器在 `lib/experience-sources/file-view/`。评论组件按面板、选区、输入和线程分组                                             | `lib/resume-comments/document.ts` 复用跨端锚点。保存成功后由 `store/resume/working-document-sync.ts` 通知订阅方                             |
| 助手                 | `pages/assistant/hooks/` 负责画布、会话、输入和消息流。`lib/ai/agent/` 内的上下文、证据、读取、消息转换和运行循环各自维护                                                                              | 只有启动助手时才需要注册全部工具。纯工具直接引用实现，避免引入注册入口                                                                      |

## 共享和运行环境

上表省略的前端路径均相对于 `src/`。新页面遵循 [仓库约定](../AGENTS.md)，页面组件放在 `components/`，避免生成额外路由。通用行为放 `hooks/`，基础控件放 `components/ui/`。业务钩子随消费者维护。模块内部直接引用实现，`index.ts` 只组合或导出。保留已有零依赖入口和动态导入，尤其是编辑器、文件引擎和模板资源。

- 浏览器只允许引用架构测试列出的纯协议和计算模块。访问 Supabase 的代码通过前端客户端发起。Node 接口位于 `api/`，处理逻辑位于 `server/`，共用入口保持 Node 可解析的扩展名。
- Edge 函数从各自目录启动。跨函数复用的请求读取、文件校验和存储桶定义放在 `supabase/functions/shared/`。该目录也包含服务端私有实现。浏览器和模型代理只共享上游超时值，各自保留等待余量。
- 迁移文件时同时更新调用方、相对资源、测试替身、路径匹配、`scripts/workspace/chunks.ts` 和构建脚本的 manifest 键。检查动态导入的实际产物，保持样式顺序和现有路由。

## 怎么验证

单元测试放在源码附近的 `__SPEC__/`。跨模块契约、集成、浏览器、生产包和数据库测试放在 [tests](../tests/) 对应子目录。助手和跟进暂缓页面交互补测，底层规则和状态仍进入全量覆盖率。

| 检查                                               | 命令                                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 单文件页面边界、全图循环、跨运行环境依赖与分包路径 | `pnpm test:architecture`                                                                          |
| 类型、格式与文件行数                               | `pnpm typecheck`、`pnpm format:check`                                                             |
| 全量前端覆盖率                                     | `pnpm test:coverage:frontend` 汇总 Vitest 与 Chromium。行覆盖率至少 95%，同时查看语句、分支、函数 |
| 生产包与公开页                                     | `pnpm build`、`pnpm seo:check --local`、`pnpm test:smoke`                                         |
| 浏览器兼容性与数据库                               | 按影响范围执行 `pnpm test:e2e --browser=webkit`。只对隔离的测试数据库执行 `pnpm test:db`          |

Edge 函数的独立文件校验见[测试说明](../tests/README.md#运行方式)。静态图覆盖源码中可以解析的字符串导入、类型引用、转导出和动态导入。运行时拼接、样式、资源加载和浏览器时序还需构建与实际交互验证。历史决策见[设计](superpowers/specs/2026-12-22-project-organization-design.md)和[执行记录](superpowers/plans/2026-12-22-project-organization.md)。
