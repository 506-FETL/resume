# 项目目录与依赖边界

本项目采用三层前端结构（以下路径均相对于 `src/`），配合按风险分级的写入一致性策略与 `@tanstack/react-query` 查询缓存。详细演进记录见[架构瘦身与协作根治规格](superpowers/specs/2026-12-29-architecture-simplification-design.md)。

## 一、三层结构与落点

| 层级                      | 目录                                                                                       | 职责与边界                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. 领域模块**           | `modules/<领域>/`                                                                          | 按实际需要划分 `contracts/`（跨域协议）、`domain/`（纯规则，禁读宿主全局/时间/随机数与界面框架）、`application/`（应用用例）、`adapters/`（Supabase/IndexedDB/Automerge/Yjs/文件读写）、`flows/`（跨页协作与组件流程）、`store/`（单域业务状态）与 `ui/`（领域复用组件）。**直接按具体文件导入，不建大总出口（barrel `index.ts`），保留按需分包与懒加载边界。** |
| **2. 页面**               | `pages/<页面>/`                                                                            | 按 `components/`、`hooks/`、`store/`、`utils/`、`types.ts`、`index.tsx` 组织单页交互。页面之间私有实现互相隔离（由 ESLint `architecture/page-boundaries` 强制），页面不直接查询 `resume_config` 等核心表。                                                                                                                                                      |
| **3. 应用外壳与共享基础** | `app/`、`routes/`、`store/`、`components/`、`hooks/`、`lib/`、`utils/`、`home/`、`guides/` | `app/` 与 `routes/` 管启动、布局、骨架与路由预加载；`store/` 仅保留真正跨页共享状态（用户身份、简历编辑文档、简历库、分享、跟进、档案、模板、岗位定制、AI 额度）；`components/`、`hooks/`、`lib/`、`utils/` 保持业务无关；`home/` 与 `guides/` 为独立公开站，不得引入工作台、编辑器或 WASM。                                                                    |

## 二、协作引擎分工（Automerge + Yjs）

- **Automerge**（`public.automerge_documents` + `public.resume_config`）：整份简历的持久化真源；普通文本字段按 `updateText` 字符级合并，枚举/日期/结构按原子字段或 `entryId` 合并。
- **Yjs**（`public.resume_yjs_states` + `yjs:resume:<resumeId>:<sessionId>` 频道）：9 个富文本字段的多人实时协同引擎与远端光标。
  - **持久化加载与差异重建**：房主开会话或重连时从 `resume_yjs_states` 加载二进制状态与 `field_hashes`，仅对独立修改产生哈希差异的字段原子重建，取消固定定时器竞态。
  - **两步状态向量同步**：`SupabaseYjsProvider` 采用 `yjs-sync-step-1` / `yjs-sync-step-2` 双向差量补齐，断线重连不丢任一端本地编辑。
  - **房主文档级单写者镜像**：协作模式下 `SimpleEditor` 不再逐端经 `onChange` 写回 Automerge；房主侧文档观察器统一按 300ms 去抖将变更的 fragment HTML 写回 `useResumeStore` 与 Automerge，并定时落库 `resume_yjs_states`。
  - **外部写入统一经由 Yjs**：AI 助手、校对建议、准备引导示例经 `registerRichTextExternalWriteHook` 自动同步到活跃 `Y.Doc`；历史恢复（`restore_resume_version`）与 ATS 采纳（`save_resume_with_ats_progress`）在数据库同事务清除 `resume_yjs_states`。

## 三、写入一致性分级与查询缓存

- **A 档（不可逆、资金与 AI 额度、对外发布与设密、删除、历史恢复、防重复创建）**：保留数据库事务回执/操作号与明确的失败核实。
- **B 档（普通字段编辑、改名、单行配置、状态切换、ATS 建议采纳）**：使用字段级原值或修订号乐观锁，失败整笔回滚并提示用户刷新重试，不新建回执表或跨会话补记流程。
- **C 档（纯界面状态与只读视图）**：不做并发防御；分享管理、经历档案与投递公司详情等云端只读缓存与在途去重统一托管给 `@tanstack/react-query`（`src/lib/data/query-client.ts`，独立打入按需 `query-cache` 分包，避免拖累未登录入口、游客简历库与公开分享页首屏），查询键带账户标识以隔离切号。

## 四、启动、构建与自动化护栏

- **ESLint 护栏**（`eslint.config.js`）：
  - `architecture/page-boundaries`：禁止跨页私有引用与非懒加载页面入口。
  - 纯领域规则（`src/modules/*/{contracts,domain}/`）：禁止访问 `window`/`document`/`fetch`/`Date.now`/`Math.random` 及 React/Zustand/传输层。
  - 核心表保护：禁止 `src/{pages,components,store}/` 直接 `.from('resume_config'|'resume_config_versions'|'automerge_documents'|'resume_yjs_states')`。
- **架构与产物契约测试**（`pnpm test:architecture` → `tests/contracts/engineering/architecture.test.ts`）：
  - 校验无静态循环依赖、路由/页面无运行时加载环。
  - 校验公开首页与指南静态隔离，跨运行环境白名单（浏览器 ↔ 6 个 Edge 共享契约、Node ↔ 2 个契约、Edge 不互引）。
  - 校验 `scripts/workspace/chunk-sources.ts` 分包映射有效性，以及生产构建清单 `dist/.vite/manifest.json` 闭包与凭据安全扫描。
- **常用验收命令**：
  - `pnpm format:check`：更新日志、ESLint（零警告）与 Prettier 校验。
  - `pnpm typecheck`：覆盖应用、Node 脚本与测试三套 TypeScript 配置。
  - `pnpm test` / `pnpm test:architecture`：单元测试与架构契约测试。
  - `pnpm build && pnpm seo:check --local`：生产包、SSR 公开页、API 类型与本地 SEO 检查。
  - `pnpm test:db` / `pnpm test:smoke`：隔离 Postgres 事务回归与生产包浏览器冒烟。
