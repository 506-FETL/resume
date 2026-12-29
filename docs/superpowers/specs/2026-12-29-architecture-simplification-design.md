# 架构瘦身与富文本协作根治设计

结合实测代码结构、协作链路、数据库迁移和构建约束，分五期完成整体优化。目标是消除过度分层、收敛手写缓存与过重护栏、清理冗余依赖，并彻底解决多人共写富文本时的数据覆盖与重复问题。

## 一、总体决策与范围边界

- **保留 Automerge + Yjs 双协作引擎，不做合并或降级锁。** 同一段富文本多人实时共写是高频常态；Automerge 继续作为整份简历的持久化真源，Yjs 负责 9 个富文本字段的字符级协同与选区光标。两者衔接处彻底根治。
- **保留匿名离线与云端双存储。** 离线模式是否取消未纳入本次授权，先不动离线业务能力，通过分层收敛和查询缓存降低其上层维护成本。
- **普通字段编辑不改为 `updated_at` 粗锁。** 调研核实简历改名、岗位字段、档案改名、助手消息、账号资料等在数据库层均已采用字段级原值比对或 `revision` 乐观锁，且不建回执表，比按 `updated_at` 粒度更细、误冲突更少，维持现状。
- **仅降级过度的 B 档回执（`ats_progress_receipts`）。** 分享冻结与检查点、历史恢复、版本保存、删除确认、档案上传预留、投递原件更正均涉及不可逆变更、文件上传或防重复，归 A 档保留。
- **不删除历史季度归档 `docs/archive/`，不自动向生产环境发布迁移或函数。** 数据库与 Edge 变更仅在隔离环境验证，上线留待用户确认。

## 二、阶段一：富文本协作根治

### 1. Yjs 状态持久化与无竞态初始化

- 新增表 `public.resume_yjs_states`：`resume_id uuid primary key references public.resume_config(resume_id) on delete cascade`、`user_id uuid not null references auth.users(id) on delete cascade`、`state bytea not null`、`field_hashes jsonb not null default '{}'::jsonb`、`updated_at timestamptz not null default now()`。开启仅所有者读写的 RLS。
- 新增 RPC：`get_resume_yjs_state(p_resume_id uuid)` 返回 base64 编码的 `state` 与 `field_hashes`；`save_resume_yjs_state(p_resume_id uuid, p_state_base64 text, p_field_hashes jsonb)` 校验归属后原子 upsert。
- 事务失效：`restore_resume_version` 与 `save_resume_with_ats_progress` 在同一事务中删除对应 `resume_yjs_states` 行，确保全量恢复或外部批量采纳后不残留旧 Yjs 状态。
- 取消 800ms 盲等定时器：
  - **全新会话（`seed = true`）**：房主在连接广播前加载持久化的 `(state, field_hashes)`；若存在则先 `applyUpdate` 到本地 `Y.Doc`；再逐字段比对当前 Automerge HTML 哈希与 `field_hashes[key]`，仅对不存在或哈希不一致（如两次协作间单人离线/独立修改）的片段执行原子替换；完成后立即持久化并连接频道。
  - **房主重连（`seed = false`）**：先加载并应用持久化的 `state` 到 `Y.Doc`，再连接频道与在场协作者执行两步状态向量同步。因重连从同一 Yjs 血统起步，合并绝对幂等、不会重复段落。仅在订阅完成且 presence `sync` 确认无远端在场、且数据库无持久化状态时，才回落从 HTML 初始化。
- 房主在 Yjs 更新后去抖（1500ms）并在会话结束 / `pagehide` 时落库 `resume_yjs_states`。

### 2. 标准两步状态向量同步（替代全量广播）

- `SupabaseYjsProvider` 废弃 `yjs-sync-request` → 全员回发 `encodeStateAsUpdate` 的单步协议，改为 `yjs-sync-step-1`（携带 `encodeStateVector(doc)`）与 `yjs-sync-step-2`（携带 `encodeStateAsUpdate(doc, remoteStateVector)`）。
- 订阅成功后发送 `yjs-sync-step-1`；对端收到后仅回复缺失增量 `yjs-sync-step-2`，并回发自己的 `yjs-sync-step-1` 完成双向补齐。断线重连期间本地未发出的编辑和远端编辑均可双向收敛，且不再随人数放大全量流量。
- `SupabaseYjsProvider` 暴露 `waitForPresenceSync()`，替代不可靠的固定延时。

### 3. 单写者 HTML 镜像（文档级观察）

- 废弃各端 `SimpleEditor` 各自将 `onUpdate` 回写 RHF → Automerge 的多写者逻辑。
- 在协作模式下：
  - `SimpleEditor` 不再通过 `onChange` 向表单与 Automerge 回写 HTML（避免 N 端并发 LWW 覆盖和 N 倍历史膨胀，以及远端 Yjs 事务触发本地写回）。
  - **房主侧文档级观察器**直接监听 `RichTextCollabSession` 的 `Y.Doc` 变更（按 300ms 去抖，会话结束/卸载时 flush），将实际变更的 `Y.XmlFragment` 通过 `yXmlFragmentToProsemirrorJSON` + `generateHTML` 转为 HTML，统一写入 `useResumeStore`（进而落 Automerge 与 `resume_config`）。即使房主停留在其他标签页、对应编辑器未挂载，协作者的修改也能可靠落库。
  - 访客侧本地预览可由房主 Automerge 同步驱动，或在本地仅同步预览态而不触发 `docHandle.change`（避免访客向 Automerge 写富文本 LWW）。

### 4. 外部富文本写入统一经由 Yjs

- 覆盖全部 5 条已确认的绕过 Tiptap 写富文本路径：
  1. AI 助手改字段（`applyResumeFieldToDocument`）
  2. 编辑器检查/AI 校对采纳与撤销（`check-actions.ts`）
  3. 准备引导“添加示例经历”（`flows/optimization/preparation/editor.ts`）
  4. 历史版本恢复（`restore_resume_version`：DB 同事务清 Yjs 表；若同页存在活跃协作会话，先停止或重载）
  5. ATS 建议采纳（`save_resume_with_ats_progress`：DB 同事务清 Yjs 表）
- 协作模块提供具名入口 `syncRichTextFieldsToCollab(sectionKey, nextSectionData, prevSectionData)`：当该简历处于活跃协作会话时，找出值变化的富文本字段，在单个 Yjs 事务中清空对应 `Y.XmlFragment` 并用 `prosemirrorToYXmlFragment` 写入新 HTML。随后由 Yjs 广播给所有在线协作者并驱动单写者镜像与落库，彻底消除“已保存又被旧 Yjs 盖回”的缺陷。

## 三、阶段二：清理冗余依赖、死代码与降级 ATS 回执

### 1. 依赖与死代码清理

| 目标                                                                                                                                                  | 动作                                                                                   | 风险与处理                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `devicon`、`src/styles/devicon.css`                                                                                                                   | 删除包与未引用样式                                                                     | 无引用，零风险                                                   |
| `cobe`（`components/ui/globe.tsx`）、`rough-notation`（`components/ui/highlighter.tsx`）、`canvas-confetti`（`utils/confetti.ts`）及仅测试它们的 spec | 删除死代码与依赖                                                                       | 仅 spec 引用，同步移除相关测试                                   |
| `@fontsource/racing-sans-one`、`@types/lodash.throttle`、`baseline-browser-mapping`                                                                   | 删除依赖                                                                               | 0 处引用                                                         |
| `docx`                                                                                                                                                | 移至 `devDependencies`                                                                 | 仅浏览器测试夹具使用                                             |
| `file-saver`、`@types/file-saver`                                                                                                                     | 删除，改用原生 `a[download]` 工具函数                                                  | 仅 `store/resume/export.ts` 1 处使用                             |
| `d3-shape`、`@types/d3-shape`                                                                                                                         | 删除，改用纯函数三次贝塞尔路径                                                         | 仅 `progress-timeline` 1 处 `linkHorizontal`                     |
| `next-themes`                                                                                                                                         | 删除，修复 `src/components/ui/sonner.tsx` 改接自建 `ThemeProvider`                     | 修复 Toast 暗色模式不跟随手动切换的缺陷                          |
| `react-markdown` vs `streamdown`                                                                                                                      | 核对产物大小后保留更合适的一套，消除重复渲染库                                         | 若 `streamdown` 仅助手流式需要且无重依赖则统一；否则保留轻量方案 |
| `gsap`（编辑器两处非首页用法）                                                                                                                        | 将编辑器 `onboarding`、`check-highlight` 改用 `motion`，使 `gsap` 仅隔离在 `src/home/` | 保持公开首页滚动叙事不变，不污染工作台包                         |

### 2. ATS 进度回执降级（B 档）

- 新增迁移替换 `save_resume_with_ats_progress` 与 `apply_ats_suggestions`：移除 `lock_not_available` 登记回执分支，报告锁超时整笔回滚，同时在同事务中清除 `resume_yjs_states`；并在迁移中回收 `pending_ats_progress`、`recover_ats_progress`、`register_ats_progress` 与 `private.ats_progress_receipts`（遵循“受控升级按数据库、Edge、前端顺序发布”，先于线上核对无待补记行后再删除回执表，本次先做单步干净替换并给出上线前核对 SQL）。
- 删除前端待补记 UI 与状态（`pending-progress` 组件、`readPendingProgress`/`recoverProgress`、`inspectProgress`、`report-pending` 分支及相关测试），约减 250 行代码。

## 四、阶段三：护栏降重与规范分级

- **收敛自研架构检查（2,708 行 → 配置 + 精简核验）**：
  - 安装 `eslint-plugin-import-x` 或使用现有 ESLint 能力，把**页面私有边界**、**跨运行环境白名单**（浏览器禁引服务端、Edge 不互引）、**纯领域禁读宿主全局**（`no-restricted-globals`/`no-restricted-properties`）和**循环依赖检查**收敛到 ESLint 配置。
  - 删除针对 `composition/`、`modules/*/public/`、`flows/`、六层隔离、逐符号转发和写死源文件路径可达性的过时检查（原 `domain-boundaries.ts`、`public-access.ts`、`host-access.ts`、`public-ports.test.ts` 大部）。
  - 保留少量高价值契约测试：
    1. **构建产物闭包校验**（读 `dist/.vite/manifest.json`）：验证公开首页与指南产物绝不引入工作台/编辑器/WASM，验证浏览器产物不含 `service_role` 等服务端凭据，验证 Worker 数量和关键分包名。
    2. **静态循环依赖与页面边界检查**。
    3. **数据库直查保护**：禁止页面/组件直接 `.from('resume_config')` 等敏感表绕过归属查询。
- **调整覆盖率门槛**：取消全仓 95% 强制合并门槛（`tests/frontend-coverage/report.mjs` 中取消阻断或改为信息报告，移除为凑覆盖率而写的无价值测试，保留核心领域/写入/协作测试）。同步更新 CI 与 `tests/README.md`。
- **更新 `AGENTS.md`**：增加写入一致性风险分级规则（A 档不可逆/资金/发布/删除保留回执，B 档普通字段编辑使用乐观锁，C 档纯界面状态不做并发防御），防止后续迭代重新膨胀。

## 五、阶段四：目录收敛为三层结构

目标结构：

1. **领域模块 `src/modules/<领域>/`**：收拢原 `composition/`、`modules/*/public/` 与跨页 `flows/`，按需分为 `contracts/`（跨域纯协议与服务端共享契约）、`domain/`（纯规则）、`data/`（合并或精简原适配器与薄用例）与 `ui/`（跨页复用的领域 UI）。对外直接按具名文件导入，不建大总出口（`index.ts` barrel），避免破坏懒加载和分包。
2. **页面 `src/pages/<页面>/`**：收拢单页 `flows/`（`assistant`、`collaboration`、`workspace/dashboard` 及各单页子目录）和单页 `store/`（`store/collaboration`、`store/assistant`）。
3. **应用外壳与共享层**：`src/app/`、`src/routes/`、`src/store/`（仅保留真正跨页状态）、`src/components/`、`src/hooks/`、`src/lib/`、`src/utils/`。

分四批迁移，每批同步更新 `scripts/workspace/chunk-sources.ts`、`vite.config.ts`、`scripts/public-pages/first-resume.mjs`、`scripts/seo/build-seo.mjs`、`vitest.config.ts`，并独立验证构建、单测与冒烟：

- **4a**：清除 `modules/*/public/`（38 文件：24 个纯转发直接改指向真实实现，14 个有逻辑文件并入所属模块）。
- **4b**：清除 `src/composition/`（35 文件：按调研映射全部并入对应 `modules/<领域>` 或 `pages/index`、`pages/assistant`）。
- **4c**：单页 `flows/` 与单页 `store/` 下沉（`assistant` 先解耦骨架偏好、`collaboration`、`workspace` 启动部分归 `app/runtime`）。
- **4d**：跨页 `flows/` 10 个子目录按领域并入 `src/modules/<领域>/`，删除空 `src/flows/` 与 `src/composition/`。

## 六、阶段五：接入 `@tanstack/react-query` 替换手写读缓存

- 安装 `@tanstack/react-query`，在 `src/workspace-app.tsx` 挂载 `QueryClientProvider`（严禁进入公开首页和指南入口，保证首屏分包零增长）。
- 统一 Query Key 规范：`[domain, userId ?? 'anon', resource, ...params]`，利用 `userId` 自动实现账户隔离，切号时清缓存或随 key 失效，替代手写 `accountRevision` / `libraryGeneration` / `requestId` / 在途去重。
- 逐域迁移（由简到繁）：
  1. `experience-sources`：替换 `reads` / `page-cache` / `preload`，写入改用 `setQueryData` 与 `invalidateQueries`。
  2. `share`：替换 `data/requests`、`management` 中的 `readCached`/`pageRequestId`/`statsRequestId`、`readers`。
  3. `tracker`：替换 `account-scope`、查询层缓存与批量读封装（保留 60 条合批策略），`field-writes` 逐字段草稿/回滚和 `workflow` 队列留在 Zustand。
  4. `resume-library`：替换 `cache-model` / `load-cache` / `read-page` 与列表 `requestId` 去重，IndexedDB + 云端分页合并逻辑保留在 `queryFn` / `useInfiniteQuery` 中。
- 保留在 Zustand 的状态：编辑器当前简历文档、跟进字段写入与工作流草稿、助手输入草稿与流式状态、岗位副本生成任务、分享创建回执日志。
- 同步重写精简版 `docs/architecture.md`，反映最终三层架构、协作数据流、风险分级与查询缓存规范。

## 七、总体验收标准

- **协作回归**：新增并运行双端 `Y.Doc` + 模拟频道复现测试，覆盖：① 外部写入（助手/检查/示例注入）同步至 Yjs 且不被覆盖；② 房主慢网重连零重复；③ 断线双端编辑重连后双向收敛；④ 单写者镜像不产生重复 Automerge 写入。
- **数据库验证**：隔离 Postgres 重放全量迁移（含新增迁移），运行 `pnpm test:db` 验证 `resume_yjs_states` RLS、事务清空与 `save_resume_with_ats_progress` 行为。
- **静态与构建**：每阶段及最终运行 `pnpm format:check`、`pnpm typecheck`、`pnpm test`、`pnpm test:architecture`、`pnpm build`、`pnpm seo:check --local`。
- **生产包与功能冒烟**：核对 `dist/.vite/manifest.json` 入口隔离、分包预算（确保空库首屏不退化）与 `pnpm test:smoke`。
