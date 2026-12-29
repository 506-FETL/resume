# 架构瘦身与富文本协作根治实施计划

对应规格：[2026-12-29-architecture-simplification-design.md](../specs/2026-12-29-architecture-simplification-design.md)。当前分支 `codex/library-pilot-phase2`，不新建或切换分支，不推送远端，不向生产部署迁移或函数。

## 阶段一：富文本协作根治

1. **补齐失败复现测试（先红后绿）**
   - 在 `src/modules/collaboration/adapters/richtext/__SPEC__/richtext.test.ts` 与相关协作测试中补充 4 组复现用例：
     - 外部写入富文本后协作端继续输入导致外部修改被覆盖；
     - 房主重连慢网（超 800ms 或 presence 未同步）触发重复种子化导致段落翻倍；
     - 断线期间双端各自输入，重连后单向 `sync-request` 导致重连方编辑未推给对方；
     - 多端同时接收 Yjs 更新时各端都触发 `onChange` 回写 HTML。
2. **数据库迁移：`supabase/migrations/20261229010000_resume_yjs_states.sql`**
   - 建表 `public.resume_yjs_states` + RLS（仅所有者读写）。
   - 建 RPC `get_resume_yjs_state`、`save_resume_yjs_state`。
   - 更新 `restore_resume_version`（同事务清理 `resume_yjs_states`）。
   - 补充 `tests/database/` 对应回归验证。
3. **两步状态向量同步 + 持久化加载 + 取消 800ms 定时器**
   - 改造 `SupabaseYjsProvider`：改用 `yjs-sync-step-1` / `yjs-sync-step-2` 双向差量同步，暴露 presence 同步信号。
   - 新增 `modules/collaboration/adapters/richtext/persistence.ts`：读写 `resume_yjs_states`、计算每字段稳定 HTML 哈希。
   - 改造 `RichTextCollabSession` 与 `editor-session.ts`：按 `seed` 与 `field_hashes` 精确初始化/重连，定时及退出落库。
4. **单写者文档级镜像与外部写入接入**
   - 房主侧监听 `Y.Doc` 变更，300ms 去抖通过 `yXmlFragmentToProsemirrorJSON` + `generateHTML` 写回 `useResumeStore`（不再依赖某个编辑器是否挂载）。
   - 协作模式下 `SimpleEditor` 禁用 `onChange` 回写 Automerge。
   - 新增 `syncRichTextFieldsToCollab`，接入 `store/resume/apply-field.ts`、`pages/resume/editor/utils/check-actions.ts`、`flows/optimization/preparation/editor.ts`，并在历史恢复时同步停用/重载当前简历的协作会话。
5. **阶段一验收**：协作全量单测、数据库迁移与测试、`pnpm typecheck`、`pnpm build`。

## 阶段二：冗余依赖清理与 ATS 回执降级

1. **删除死代码与冗余依赖**
   - 删 `src/styles/devicon.css`、`src/components/ui/globe.tsx`、`src/components/ui/highlighter.tsx`、`src/utils/confetti.ts` 及其无效 spec。
   - 移除 `devicon`、`cobe`、`rough-notation`、`canvas-confetti`、`@types/canvas-confetti`、`@fontsource/racing-sans-one`、`@types/lodash.throttle`、`baseline-browser-mapping`；`docx` 移至 `devDependencies`。
   - 替换 `file-saver`（`store/resume/export.ts`）、`d3-shape`（`progress-timeline`）、`next-themes`（修复 `sonner.tsx` 主题同步）。
   - 核对并统一 `react-markdown` / `streamdown`；将编辑器 2 处 `gsap` 改为 `motion`。
   - 清理 `tests/.cache/` 残留未跟踪文件。
2. **降级 ATS 进度回执**
   - 新增迁移 `supabase/migrations/20261229020000_simplify_ats_progress.sql`：替换 `save_resume_with_ats_progress`（锁超时整笔回滚，同事务删 `resume_yjs_states`）与 `apply_ats_suggestions`，移除回执函数与表。
   - 删除前端 `pending-progress` 组件、`readPendingProgress`/`recoverProgress`、`inspectProgress`、`report-pending` 分支及对应测试。
3. **阶段二验收**：`pnpm format:check`、`pnpm typecheck`、`pnpm test`、`pnpm test:db`、`pnpm build`。

## 阶段三：架构护栏降重与规范更新

1. **迁移规则至 ESLint 与精简构建产物检查**
   - 在 `eslint.config.js` 补齐跨运行环境限制、纯领域禁用宿主全局与页面边界规则。
   - 精简 `scripts/architecture/` 与 `tests/contracts/engineering/`：移除旧六层、`composition`/`public`/`flows` 端口和写死路径可达性检查；保留循环依赖、跨环境白名单、数据库敏感表直查保护和 `dist/.vite/manifest.json` 产物闭包/凭据扫描。
2. **调整覆盖率门槛与写作规范**
   - 取消全仓 95% 强阻断门槛，保留关键模块与回归用例检查，更新 CI 与 `tests/README.md`。
   - 在 `AGENTS.md` 加入写入风险分级条款（A/B/C 档）。
3. **阶段三验收**：`pnpm format:check`、`pnpm typecheck`、`pnpm test:architecture`、`pnpm test`、`pnpm build`。

## 阶段四：目录三层收敛

按 4 批顺序执行，每批均更新 `scripts/workspace/chunk-sources.ts`、构建配置与测试 mock，并完整跑 `typecheck` + `test` + `build`：

- **4a**：清除 `src/modules/*/public/`（38 文件），24 纯转发直接指向实现，14 逻辑文件并入模块。
- **4b**：清除 `src/composition/`（35 文件），并入各领域模块或所属单页。
- **4c**：单页 `flows/`（`assistant`、`collaboration`、`workspace/dashboard`）与单页 `store/`（`collaboration`、`assistant`）下沉页面；`workspace/start` 与 `project-changes` 归入 `src/app/runtime/`。
- **4d**：跨页 `flows/` 10 个目录逐域并入 `src/modules/<领域>/`（单页子目录落对应页面），同步更新 `scripts/public-pages/first-resume.mjs`、`vitest.config.ts`，删除空 `src/composition/` 与 `src/flows/`。

## 阶段五：接入 `@tanstack/react-query` 与文档定稿

1. 安装 `@tanstack/react-query`，在 `src/workspace-app.tsx` 配置 `QueryClientProvider`（隔离公开页）。
2. 逐域替换手写读缓存、请求代次与在途去重：`experience-sources` → `share` → `tracker` → `resume-library`（保留 60 条合批与本地+云端分页合并）。
3. 重写精简版 `docs/architecture.md`，同步更新 `docs/superpowers/README.md`。
4. 全仓验收：`pnpm format:check`、`pnpm typecheck`、`pnpm test`、`pnpm test:architecture`、`pnpm test:db`、`pnpm build`、`pnpm seo:check --local`、`pnpm test:smoke`。

### 本轮查询缓存复查

- 实现已完成。职业档案、分享管理和跟进公司的查询结果由 React Query 保存。移除 Zustand 中的第二份缓存，删除 `read-cache` 和 `option-pages`，将助手会话、看板及简历和版本选择器迁到同一客户端。写入时仍核对归属，保留业务回执和请求合批。
- 实测在 `workspace-app.tsx` 静态引入 Provider 会让访客入口超出原有脚本预算。改在 `App.tsx` 的登录保护内按需挂载，简历库和编辑器打开分享弹窗时使用同一个客户端。构建检查覆盖首页、指南、访客工作台和简历库。
- 本地数据库验证已完成。独立 PostgreSQL 17.12 实例通过 29 项测试。补齐 ATS 测试依赖的历史恢复和版本迁移，历史恢复测试加载 Yjs 迁移。验证首次初始化保留原稿、ATS 事务失败保留正文和协作状态、成功清除旧状态，以及重放历史恢复不会删除后续协作状态。没有修改迁移或连接线上项目。
- 前端验证已完成。格式、类型、构建和 9 项架构检查通过。覆盖率测试通过 2,350 项，行覆盖率 86.87%。Chromium 242 项、WebKit 9 项、生产包冒烟 141 项和本地 SEO 50 页均通过。前端使用模拟接口，覆盖预取复用、切号后迟到响应、按范围刷新、失败重试和分页。ATS 用例分别断言文档初始化保留原稿、采纳失败无正文改动、重试只提交一次修改。
- 当时发现旧客户端补记成功后仍留下不可用的回执。后续已在 `20261229032000` 迁移修复并覆盖旧协议实际升级，详见[复查整改记录](2026-12-29-review-closure.md)。原计划中的状态归属、权限、分享和版本保存决策也以该次复查为准。

## 审查与发布

用户审查待进行。所有实现保留在工作区。只在本机隔离数据库验证，未检查线上项目，未发布。
