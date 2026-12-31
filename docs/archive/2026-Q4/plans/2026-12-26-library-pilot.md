# 简历库维护成本试点实施计划

配套[设计规格](../specs/2026-12-26-library-pilot-design.md)。工作树为 `.worktrees/library-pilot`，从 `57a4be85` 分离检出。以下命令均在该工作树根目录运行，源码短路径相对于 `src/`。第一阶段已获准实施，逐项结果见[试点复盘](../../../postmortems/2026-12-26-library-pilot.md)。

## 复审核对项

原执行记录保留在下文，最终结果以[复审记录](../../../postmortems/2026-12-26-library-pilot.md)为准。

- [x] 先复现编辑关窗重开、旧回执晚到及实时刷新让卡片退出搜索。验证输入、保存状态、冲突、账户代次和回焦。延迟真实回执复现同一窗口继续键入丢失，保存期间两个字段改成只读。统一由弹窗根据回执更新列表。
- [x] 先复现写入后读回缺失、抛错、空库引导卸载和已预热的候选未更新。补充取消、关窗、切号、候选重新读取与原页列表断言。验证搜索期间导入异名副本失败时的提示和清空搜索后的实际条数。
- [x] 拦截生产分包首个请求，验证移动菜单失败、重试和同一文件还原。共享具名文件操作的重试结果，维持懒加载及存储隔离。
- [x] 修复 WebKit 选择岗位原稿后退出偶发丢焦，重复覆盖桌面、移动端减少动效及键盘操作。
- [x] 分开记录演练中的业务、接线、同步声明和测试调整。保存独立测量脚本与步骤，按实际精度重新核对平局。
- [x] 按原口径记录中间版和最终版的独立走查。只查源码时四题实读合计持平，空库一题未通过。补充原有业务定位文档，另测从业务定位开始的结果，不替换原始记录。
- [x] 复现生产包预览和编辑脚本重试失败，统一原有分包的加载入口，保留独立窗口状态。验证预览与编辑双向打开，复测空库首屏请求数。只用修复后的包进行最终验收。

### 本次复审的状态

| 环节 | 结果 |
| --- | --- |
| 实施 | 第一阶段的状态、空库、下载和还原已完成。编辑回执从弹窗直接进入列表，卡片退出时不会一起卸载编辑窗口。卡片和列表共用已加载的弹窗入口，手机空库维持 36 个脚本 |
| 回归与复审 | 2,124 项 Vitest、237 项 Chromium、22 项 WebKit、134 项生产冒烟通过。合并行覆盖率 95.16%。本地数据库、迁移重放、Edge、部署脚本和 SEO 已核对。生产复测暴露的分包重试和手机首屏预算问题都在最终版本复测 |
| 维护成本 | 固定路径 23 → 18。无文档引导的独立走查 28 → 28，空库查阅量增加，未满足原定的单题限制。从各自业务索引进入为 31 → 19，单列这组结果 |
| 实测和审查 | [最终逐轮表](../assets/2026-12-26-library-pilot-final.csv)和[脱敏请求与读写记录](../assets/2026-12-26-library-pilot-final.jsonl.gz)对应最终生产包。[复现步骤](../../../../tests/smoke/library/README.md)包含同机重放命令。实施与本地验收已完成，用户审查待进行。未推广、提交、推送或发布 |

## 执行顺序

先记录基线，再分别处理状态类型、空库判断、备份。前两项互相独立。备份先固定两条路径的行为，单独改还原，最后改下载。每个结果可独立验收和撤回。如果还原的兼容性不能证明，保留其原装配，下载仍可单独验证。最后用同样的题目复测，并判断是否值得继续。

## 1. 固定对照条件

- [x] 核对 `git status --short --branch`、`git rev-parse HEAD`、`git worktree list`。如起点已变，先记录实际差异，在同一新基线上重测。保护其他改动。使用 Node.js 24、pnpm 10.33.3 和当前锁文件，工作树独立安装依赖。
- [x] 按[测试说明](../../../../tests/README.md)准备合成数据和隔离环境。使用一份完整稿、一份缺模板和外观的旧稿、一份同名不同 ID 的稿件、一份有父稿和岗位信息的副本。云端使用可控回执，记录中不保留凭证、备份原文及个人信息。
- [x] 先跑下面的检查。保留测试名称和失败详情，不能用测试数量抵消消失的原用例。在实现前保存基线生产包的清单、首屏及首次操作的请求顺序，复测使用同一设备、同一数据和相同冷缓存条件。

```sh
pnpm review:architecture
pnpm review:architecture --impact src/modules/resume/adapters/indexeddb/storage/backup.ts
pnpm test:architecture
pnpm test src/store/resume-library \
  src/pages/resume/__SPEC__/library-state.test.ts \
  src/pages/resume/components/resume-card/__SPEC__/card.test.tsx \
  src/pages/resume/components/__SPEC__/sync-and-edit.test.tsx \
  src/modules/resume/adapters/indexeddb/__SPEC__/backup.test.ts \
  src/modules/resume/adapters/indexeddb/__SPEC__/transfer.test.ts \
  src/modules/resume/adapters/supabase/__SPEC__/library-metadata.test.ts
```

### 固定四题的核对范围

下表列出当前路径，每道题的同一文件只计一次。用题目中的操作名称或错误信息开始查找，不把完整文件列表交给首次定位的人。用互不共享答案的两次独立走查分别检查基线与候选版本，给出相同场景和停止位置。记录打开的生产文件、搜索词、答案与遗漏。允许直接查符号或文案，读得更多或更少均保留原因。缺少独立演练时只报告静态路径，推广结论留待验证。以下仅核算生产代码。面向用户的需求演练与这轮架构改造各记一份差异。

| 题目               | 基线所需文件                                                                                                                                                                                                                                                   | 改造后要复核的变化                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 内联传入保存时间戳 | `pages/resume/components/` 的 `edit-resume-dialog/index.tsx`、`resume-card/dialogs.tsx`，以及 `store/resume-library/` 的 `index.ts`、`state.ts`、`types.ts`、`listing/resume-list.ts`、`library/index.ts`、`library/create-slice.ts`                           | 追到失效函数如何使用收到的时间戳，实时订阅的行为另做回归。总类型随切片生效，演练不再需要额外改总类型                  |
| 空库刷新           | `routes/workspace/first-resume.ts`、`pages/resume/components/library-page/index.tsx`、`pages/resume/utils.ts`、`store/resume-library/selection/empty.ts`                                                                                                       | 两个入口都指向原选择器，去掉页面转导                                                                                  |
| 备份文件名         | `pages/resume/components/resume-card/index.tsx`、`composition/library/backup.ts`、`modules/resume/public/backup.ts`                                                                                                                                            | 中间一步换为已有 `local-documents.ts`。到文件名赋值为止，不把序列化计入此题                                           |
| 导入读回失败       | `flows/resume/creation/hooks/use-creation-flow/flow.ts`、`composition/library/{backup,local-documents}.ts`、`modules/resume/public/{backup,offline-reads}.ts`、`modules/resume/adapters/indexeddb/` 的 `storage/backup.ts`、`queries.ts`、`storage/hydrate.ts` | 对比创建流程、公开备份、存储备份、`indexeddb/read-model.ts`。两边都查到写入完成和读回如何返回空值或抛错，底层建库不计 |

第一题把 [sync.test.ts](https://github.com/506-FETL/resume/blob/f21d3786d37e586ee6853186e5a749fabe4ee643/src/store/resume-library/__SPEC__/sync.test.ts) 中已有的三字段对象直接写进 `updateResume` 调用，作为永久回归。其余三题分别推演刷新时判空条件、文件名日期格式、已写入但读回失败的提示。以临时差异或逐行修改清单核实所需改动，单列行为、纯接线、架构规则和测试，不交付这些假设性的行为改动。

### 对照组的复查方式

```sh
git grep -lE 'applicationMajor' 57a4be85 -- src supabase/functions | grep -v /__SPEC__/
git grep -lE 'sharePurposeDefaults' 57a4be85 -- src supabase/functions | grep -v /__SPEC__/
git grep -lE 'followUpPeriod\(|TRACKER_FOLLOW_UP_STALE_DAYS|staleBefore' 57a4be85 -- src supabase/functions | grep -v /__SPEC__/
git grep -lE 'staleBefore|p_stale_before' 57a4be85 -- supabase/migrations
git grep -l 'applicationMajor' 57a4be85 -- supabase/migrations
```

复测工作区时去掉提交号，核对未跟踪的新文件是否属于样本。候选数分别为 14、3、9、5 和 2。还要走查未直接命中关键字的调用方。

- 字段从 [applicationInfo.ts](../../../../src/modules/resume/contracts/schema/form/identity/applicationInfo.ts) 和 [normalize.ts](../../../../src/modules/resume/contracts/schema/normalize.ts) 追到编辑、`classify-leaf.ts`、模板、锚点和脱敏。参照 [fields.test.tsx](../../../../src/pages/resume/editor/components/forms/__SPEC__/fields.test.tsx)、[协作操作](../../../../src/modules/resume/adapters/automerge/document/operations/__SPEC__/sync.test.ts)和[评论锚点](../../../../tests/contracts/edge/comment-anchors.test.ts)。另查 `private.verified_restore_snapshot` 的默认字段及严格比对，区分模板示例与真实写入约束。
- 分享从 [purpose.ts](../../../../src/modules/share/domain/purpose.ts) 追到创建表单和 [create-release.ts](../../../../src/modules/share/application/create-release.ts)，再查原值回填和 `p_show_phone`。对照[对话框测试](https://github.com/506-FETL/resume/blob/aed6f9ebaaae6159c179583acb74fc9716d5a520/src/flows/share/__SPEC__/dialogs.test.tsx)与[发布测试](../../../../src/modules/share/application/__SPEC__/release.test.ts)。默认值、用户显式覆盖和旧链接分别看。
- 跟进从 [follow-up.ts](../../../../src/modules/tracker/contracts/follow-up.ts) 追到域判断、分页、计数和工作台，核实 SQL 接收的截止时刻。对照[时钟边界](../../../../src/modules/tracker/contracts/__SPEC__/follow-up.test.ts)和[筛选测试](../../../../src/modules/tracker/domain/process/__SPEC__/filtering.test.ts)。另查临界前后、显式日期和归档，不改历史迁移。

## 2. 先修复能复现的状态类型偏差

- [x] 在 `src/store/resume-library/__SPEC__/sync.test.ts` 的「添加和修改本地简历时两份列表保持同步」中内联现有对象，保留两份列表和 `invalidate('local-a', 'v2')` 的断言。运行 `pnpm exec tsc -p tsconfig.app.json`，预期仅本次改动新增 TS2353。Vitest 通过不能证明类型正确。
- [x] 在 `store/resume-library/types.ts` 用五个已有切片接口组合 `ResumeListState`。参考 [ResumeState](https://github.com/506-FETL/resume/blob/f21d3786d37e586ee6853186e5a749fabe4ee643/src/store/resume/form.ts) 的写法。只导入类型，保留现有导出路径，确认没有同名且不兼容的切片字段。
- [x] 在 `listing/resume-list.ts` 给保存结果的字段组合命名为 `ResumeListUpdate`，供切片和 `edit-resume-dialog/index.tsx` 的成功回调以类型方式复用。确认这两处均为保存后的展示值，不能复用允许缺字段和 null 的输入补丁。保留 `state.ts`、选择状态、保存代码与订阅逻辑。
- [x] 执行 `pnpm typecheck` 和第 1 节的定向测试。用现有用例确认本地与全量列表同步、云端返回其他窗口更新过的描述时采用实际值、同版本回声只刷新一次、失败不清输入、切号不刷新新账户。缺少的验证补在对应切片或编辑弹窗测试中。

**停止条件**　如果某个切片的字段本来就不应暴露，明确记录这个差异，先保留其对外形状。不能靠强制断言、宽泛索引签名、放宽编译器选项或改运行时合并顺序让检查通过。

## 3. 直接复用空库判断

- [x] 先运行 `pnpm test src/pages/resume/__SPEC__/library-state.test.ts`。对照 [first-resume.ts](https://github.com/506-FETL/resume/blob/acb708e22d701cfee0e89cb57339b04273fe9f13/src/routes/workspace/first-resume.ts) 的路由限制和 [分包配置](../../../../scripts/workspace/chunk-sources.ts)。核实只有正式页面和已有测试引用页面转导。
- [x] 页面与测试直接引用 `@/store/resume-library/selection/empty`。保留全部原断言。检查静态、动态、相对路径、测试替身和构建脚本，无其他消费者且移除范围经确认后再去掉 `pages/resume/utils.ts`。不调整选择器语义、首屏脚本与路由。
- [x] 复跑判空测试、`pnpm test:architecture`。构建后用 `pnpm test:smoke tests/smoke/library/first-resume.spec.ts` 和 `pnpm test:e2e tests/browser/library/library-flow.spec.ts` 核对空库接管、非空搜索无结果、刷新失败及末页删除。保留原来两处账户与错误判断的差别。

**停止条件**　首屏新增完整 Store 或编辑器依赖、原本可用的搜索框被收起、首开出现错误引导时，撤回这一项的引用调整，保留既有选择器。

## 4. 先为备份建立行为对照

- [x] 阅读 [备份现有测试](../../../../src/modules/resume/adapters/indexeddb/__SPEC__/backup.test.ts)和[卡片测试](../../../../src/pages/resume/components/resume-card/__SPEC__/card.test.tsx)。前者直接注入原始单条读取，后者替换整段下载。这两组测试都无法证明真实下载会补齐旧稿。
- [x] 在 `tests/integration/library/backup.test.ts` 覆盖实际装配与公开文件操作。沿用 [memory-database.ts](../../../../src/modules/resume/adapters/indexeddb/__SPEC__/memory-database.ts) 的合成记录和已发布模板替身，按需替换文件选择、Blob URL、点击和时钟。需要 DOM 时在测试首行声明 jsdom。不要替换待验证的装配、补全或格式校验。存储分支的故障注入留在既有 `backup.test.ts`。
- [x] 先在原实现上跑通下表的行为，再更换入口。已有断言能证明的部分直接复用。用可控 Promise 暂停读取或模板解析，断言实际库中记录、通知次数、文件内容与当前界面，避免固定延时。

| 场景                                         | 必须观察到的结果                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 同名两稿、完整稿、岗位副本                   | 点击的 ID 唯一决定正文。已有模板不查默认目录，不批量读正文。文件无顶层身份和关联字段，栏目顺序、显隐、模板、外观一致                                                                                                                                                                                                                           |
| 缺模板、缺旧外观、补全期间另一窗口编辑或移除 | 已有有效绑定不被替换。补全等待期间的新正文和新模板保留。已删除的稿件不被重建，失败不生成文件                                                                                                                                                                                                                                                   |
| 下载失败与重试                               | 读取或校验失败不点击链接。忙碌期间禁用重复触发，失败后恢复。有效文件检查 MIME、UTC 日期和 URL 释放时机                                                                                                                                                                                                                                         |
| 导入边界                                     | 10 MiB 正好等于上限时能进入文本读取，超过 1 字节不能读取。损坏、重复排序、缺失栏目、无效模板、写前取消或写入失败都不新增，不发成功通知                                                                                                                                                                                                         |
| 成功与部分成功                               | 成功后仅新增一个不同 ID 的副本，原稿保留，通知在提交后发生。分别模拟读回为空和拒绝，两种情况都已新增一次，不能自动重写或跳转。另验写入期间关窗、切号不会把旧目标设为当前简历                                                                                                                                                                   |
| JSON 与在线辅助                              | [drafts.spec.ts](../../../../tests/browser/library/drafts.spec.ts)已有下载后还原，[resume-creation.spec.ts](../../../../tests/browser/library/resume-creation.spec.ts)已有辅助开启时的坏 JSON。用已登录账户开启在线辅助，再导入有效的 `resume.JSON`。断言新增本地稿且 `/functions/v1/resume-import` 请求为零，允许正常模板与静态资源请求 |

内存数据库只能验证调用和数据结果。涉及真实事务、下载事件、浏览器失焦与导航的行为要在隔离浏览器中复核。基线若已存在与需求冲突的行为，先记录复现，单独判断是否属于本期，不把修复夹进改路径的差异中。

## 5. 先缩短还原路径

- [x] 先检查 `storage/backup.ts` 的 `parseBackup`、`appearance.ts` 的 `hasPersistedAppearance` 和模板校验。对比完整备份、旧版外观字段缺省、非法模板、合法自定义顺序的结果。只有成功写入的新稿始终带规范化外观和有效模板，才使用普通的单条读回。
- [x] 修改 `modules/resume/public/backup.ts`，去掉 `restoreBackup` 的读取函数参数。保留文件大小检查和 `importOfflineResume` 的提交顺序，拿到 ID 再调用同域 `readStoredResume(id)`。不使用输入文件代替库内回执，不引入第二次写入，不把写入失败和已写入后读回失败合并处理。
- [x] 在 `flows/resume/creation/hooks/use-creation-flow/flow.ts` 的 JSON 分支直接动态导入公开还原函数。保留现有 `isCurrent()`、`AbortController`、加载状态和错误恢复。此时 `composition/library/backup.ts` 仅保留下载绑定，卡片不变。
- [x] 迁移原测试中的注入点。通过模拟 `database.get` 针对新 ID 返回空值或抛错，断言写入次数、通知和最终条数。复跑第 1、4 节用例及 `pnpm test:e2e tests/browser/library/drafts.spec.ts tests/browser/library/resume-creation.spec.ts`。

**停止条件**　任何合法旧文件无法导入、读回需要走额外补全、失败时副本重复、原稿被改或过时会话跳转，恢复原读取绑定和调用点，保留能复现差异的测试。不得通过降低数据校验或在新入口重试写入来补救。

## 6. 让下载消费已读数据

- [x] 在 `modules/resume/adapters/indexeddb/storage/backup.ts` 把 `exportOfflineResume(read, id)` 收敛为 `serializeBackup(source)`。参数只需要现有 [OfflineResumeRecord](../../../../src/modules/resume/contracts/offline-record.ts) 的名称、描述、类型和正文。保留原顶层白名单、`parseBackup` 校验、错误和输出。不要把规范化后的整个存储对象直接写入文件。
- [x] 公开层改为 `downloadBackupFile(source)`，缺失记录沿用「找不到这份本地简历」。在公开层完成 Blob 和浏览器下载，存储层不处理 DOM。备份不再接收 `ReadOfflineResume`，迁移上传仍保留原依赖。
- [x] 在 `composition/library/local-documents.ts` 新增按 ID 下载的动作。先按需导入公开文件操作，再读取单稿并传值。保持 `getAllOfflineResumes`、`getOfflineResumeById` 的调用者与模板回退行为。不要静态导入备份、表单校验和写入模块。
- [x] 卡片从已有的 `local-documents` 具名导入 `downloadBackup`，只交付 ID。更新卡片测试的替身路径和存储测试的调用签名，保留读取、序列化、页面失败恢复的断言。用第 4 节的集成测试防止仅靠替身通过。
- [x] 检查 `git grep -nE 'composition/library/backup|downloadBackup|restoreBackup|exportOfflineResume|ReadOfflineResume' -- src tests scripts`，再用依赖图排查相对路径和动态导入。核对构建入口、后台调用、对外授权和在途记录。这个前端模块无独立表、队列或服务端接口。两条调用均已切换且移除范围经确认后，才去掉旧备份装配。若第 5 节已撤回，保留还原所需的绑定。
- [x] 复跑第 1 节检查及 `pnpm test tests/integration/library/backup.test.ts`。对照 [现有架构测试](https://github.com/506-FETL/resume/blob/aed6f9ebaaae6159c179583acb74fc9716d5a520/tests/contracts/engineering/domain-boundaries.test.ts)，卡片和文档打开的同步依赖都不能包含备份写入。单独检查创建流程的首次导入和旧稿补全。保留静态、动态、类型环与私有适配器隔离。

**停止条件**　如果新动作导致普通列表或其他读取方提前拉取备份代码、卡片需要理解存储记录、旧稿补全出现差异，恢复下载的专用绑定。下载与还原只撤回一项时，旧文件只保留撤回项需要的绑定，同时恢复该项的调用签名和测试替身。不能靠把输入类型放宽、把代码塞进总出口或改检查白名单解决。

## 7. 验收和取舍

### 工程与业务回归

按修改文件先跑 Prettier，再用 ESLint 只修复布局。以下命令是实施后的验收，不能把当前文档阶段的测试记为重构通过。

```sh
pnpm test:architecture
pnpm check
pnpm test:e2e tests/browser/library/ tests/browser/integration/library/
pnpm test:e2e --browser=webkit tests/browser/journeys/journeys.spec.ts tests/browser/library/drafts.spec.ts
pnpm test:smoke
pnpm test:coverage:frontend
```

- `pnpm check` 包含格式、类型、全量 Vitest 和生产构建。全量覆盖命令包括 Chromium 全套用例，沿用现有 95% 行覆盖率要求，不通过改排除项达标。核对原用例标题、数量和跳过原因。若 CI 分片执行，检查汇总和 WebKit 结果。
- 按[现有 CI](../../../../.github/workflows/ci.yml)核对 Edge 和数据库回归。Edge 使用 `deno test --no-config --no-lock --node-modules-dir=none supabase/functions`，数据库按[隔离测试说明](../../../../tests/README.md)在一次性空库执行 `pnpm test:db`。不连接业务库，不触发发布。缺环境或未跑的项目单列，不能写成全量通过。
- 交互验收先核实 Dia 本机 CDP。批量回归沿用 Playwright 隔离 Chromium CDP 和 WebKit，开发与生产服务分别占用本机 4176、4177，不能复用未知服务。只访问合成数据和本轮页面，通读实际提示。

### 从用户动作复核

1. 在 767 和 768 像素两侧用同名稿件，核对搜索、切换筛选、编辑、翻页、末页删除、空库引导。保存前后分别检查列表和读回值。模拟账户 A → B → A 的迟到响应及同版本实时通知。
2. 分别从桌面按钮与移动菜单下载，再从创建弹窗导入。检查失败重试、回焦、关闭重开、撤销文件选择和切号。查看新增记录 ID、内容、条数及通知。检验未开启和已开启在线辅助两种状态，核对真实请求，不能发送备份内容。
3. 对比基线和候选生产包中同一操作的构建清单与 CDP 网络记录。冷开页面、首次点击和再次点击分开测。检查旧稿与完整稿的读取次数、模板请求、实际备份分包首次下载时机，以及从点击备份到收到下载事件的耗时。发现首屏新重依赖、重复读取或稳定变慢时先查来源，再决定是否保留调整。

### 交付记录

- [x] 逐题记录基线与复测的定位路径、实际额外阅读、业务改动、纯接线文件和处数、规则改动、测试改动及失败重试。附上一次性实施的 `git diff --stat` 与新增文件清单。用相同范围复核三个对照，不以宿主数下降替代结果。
- [x] 分别评价状态、空库、下载和还原。四题静态路径合计预计从 23 次降到 18 次，建议上限 19 次。实际定位另计，至少两题减少，其余不增加。内联时间戳无需额外同步类型，所有样本均无新增的非业务改动或架构登记，原有回归全部通过。缺少实测、实际阅读未改善或改善仅来自单项时，保留分项结论，停止推广。
- [x] 不达标时只撤回对应任务的改动，不回滚其他工作，不操作用户数据。保留有关的失败证据。达标后交用户审查，后续模块另定范围。最终交付时按原日期归档并更新索引，记录真实验证、用户审查及发布状态。

## 首次试点交付时的状态

| 项目           | 本轮结果                                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 调查与设计     | 已核对 `57a4be85` 的调用链、依赖统计、四题走查和三个对照。设计时在内存中复现 TS2353，实施时将参数内联进回归测试，确认编译先失败再通过                                                                        |
| 基线验证       | Node.js 24.12.0、pnpm 10.33.3。独立架构测试 3 个文件 52 项、简历库定向测试 10 个文件 75 项通过。全量 Vitest 364 个文件 2,108 项通过，包含上述用例，不重复相加。`pnpm typecheck` 和 `pnpm format:check` 通过  |
| 环境差异       | 首跑引用了工作树之外的依赖，PDF Worker 被拒绝加载，助手缺少依赖。按锁文件安装工作树独立依赖并禁用安装脚本后，全量重跑通过。未修改锁文件或测试配置                                                            |
| 实施           | 已按批准范围完成状态、空库、下载和还原。11 个生产文件，5 个既有测试文件及 1 个新测试文件。未改架构规则                                                                                                       |
| 维护成本       | 四题固定路径 23 → 18，独立走查实读 38 → 27，同步声明 1 → 0。空库及还原两题减量，另两题持平。样本和局限见[试点复盘](../../../postmortems/2026-12-26-library-pilot.md)                                      |
| 改造后验证     | 完整检查、Chromium、WebKit 串行复测、生产包、覆盖率、Edge 与隔离数据库通过。额外 WebKit 回焦检查在原版和改造后均可间歇失败，首次试点结束时未修复。生产包[逐轮记录](../assets/2026-12-26-library-pilot.csv)只反映本机测试 |
| 用户审查与发布 | 规格和计划已获准用于第一阶段，实施结果待用户审查。未推广、提交、推送或部署                                                                                                                                   |
