# GResume 测试文件迁移清单

配合[测试组织重构方案](2026-12-22-test-organization-design.md)审查。基线为 `d5f250ac` 的本地测试收集结果。表内原文件名均指基线版本。实际去向及分批核对见[执行记录](../plans/2026-12-22-test-organization.md)。用例数按运行器展开参数后的条目计算，暂不含 PostgreSQL。

## 1. 可整文件就近迁移的 25 个文件

原路径相对于 `tests/unit/`。前五行是第一批试点，共 23 条。迁移时保留环境标记、清理步骤、测试名和断言。已有 19 个源码内测试保留原位。

| 原文件                             | 条数 | 环境  | 建议目标                                                                        | 主要行为                                         |
| ---------------------------------- | ---: | ----- | ------------------------------------------------------------------------------- | ------------------------------------------------ |
| `preview-font.test.ts`             |    3 | Node  | `src/features/resume-preview/__SPEC__/preview-font.test.ts`                     | 只为可见栏目预热字形                             |
| `resume-preview-cache.test.ts`     |   11 | Node  | `src/features/resume-preview/__SPEC__/preview-cache-state.test.ts`              | 缩略图与原字体纸页共用读取，切号失效             |
| `option-pages.test.ts`             |    2 | Node  | `src/lib/data/__SPEC__/option-pages.test.ts`                                    | 分页读取与失效                                   |
| `pagination-signature.test.ts`     |    1 | Node  | `src/components/resume/pagination/utils/__SPEC__/metrics.test.ts`               | 签名计算，真实几何另由浏览器验证                 |
| `tracker-workflow.test.ts`         |    6 | Node  | `src/features/tracker/__SPEC__/workflow.test.ts`                                | 求职阶段流转                                     |
| `diagnostics.test.ts`              |    1 | jsdom | `src/lib/__SPEC__/diagnostics.test.ts`                                          | 浏览器诊断记录与开关                             |
| `motion-subscriptions.test.tsx`    |    1 | jsdom | `src/hooks/__SPEC__/use-reduced-motion.test.tsx`                                | 订阅与卸载                                       |
| `workspace-stars.test.ts`          |    2 | jsdom | `src/lib/supabase/__SPEC__/github-stars.test.ts`                                | 公开计数缓存与过期                               |
| `resume-entry-ids.test.ts`         |    4 | Node  | `src/lib/schema/resume/__SPEC__/entry-id.test.ts`                               | 条目身份补齐与复制                               |
| `public-tools.test.ts`             |    5 | Node  | `src/guides/tools/__SPEC__/analyze.test.ts`                                     | 公开工具的分析逻辑                               |
| `guide-head.test.ts`               |    1 | jsdom | `src/guides/__SPEC__/render-head.test.ts`                                       | 静态页头输出，保留 DOM 环境                      |
| `ats-evaluation.test.ts`           |    7 | Node  | `src/lib/ats/__SPEC__/evaluation.test.ts`                                       | 证据、评分与建议联动，由 ATS 模块维护            |
| `ats-suggestions.test.ts`          |    7 | Node  | `src/lib/ats/result/__SPEC__/suggestions.test.ts`                               | 建议的校验与回退                                 |
| `comment-dom.test.ts`              |   10 | jsdom | `src/features/resume-comments/__SPEC__/comment-dom.test.ts`                     | DOM 投影与批注选区                               |
| `creation-draft.test.ts`           |    3 | jsdom | `src/features/resume-creation/__SPEC__/draft.test.ts`                           | 恢复创建草稿和模板选择                           |
| `first-resume-data.test.ts`        |    1 | jsdom | `src/routes/__SPEC__/first-resume.test.ts`                                      | 首份简历路由准备，库状态为替身                   |
| `first-resume-opening.test.tsx`    |    2 | Node  | `src/features/first-resume/__SPEC__/opening.test.tsx`                           | 无浏览器渲染，保留 Node 环境                     |
| `history-comparison.test.ts`       |    7 | jsdom | `src/pages/history/__SPEC__/comparison.test.ts`                                 | 快照构造只用于准备数据，主要断言是差异展示       |
| `library-parent-retention.test.ts` |    2 | jsdom | `src/store/resume-library/library/__SPEC__/parents.test.ts`                     | 按需保留来源摘要                                 |
| `linked-preview.test.tsx`          |    2 | jsdom | `src/pages/template/components/linked-preview/__SPEC__/linked-preview.test.tsx` | 预览组件与页面状态                               |
| `resume-tools.test.ts`             |    7 | jsdom | `src/pages/optimize/components/advanced-tools/__SPEC__/resume-tools.test.ts`    | 同一工具区的比对、关键词和基准分析               |
| `dashboard-preload.test.tsx`       |    1 | jsdom | `src/pages/index/__SPEC__/dashboard-preload.test.tsx`                           | 工作台面板预取和复用                             |
| `workspace-insights.test.ts`       |    6 | Node  | `src/pages/index/hooks/dashboard-insights/__SPEC__/insights.test.ts`            | 查询与资源生命周期                               |
| `workspace-recent-cache.test.ts`   |   17 | jsdom | `src/pages/index/__SPEC__/recent-cache.test.ts`                                 | 工作台状态主导，云端和离线数据源已替换           |
| `workspace-start.test.ts`          |    8 | Node  | `server/__SPEC__/workspace-start.test.ts`                                       | 单个服务端处理器，使用注入的 fetch，需先纳入配置 |

## 2. 需要先拆分的 7 个文件

原路径相对于 `tests/unit/`。表内的源码路径指模块，测试放入该模块最近的 `__SPEC__/`。涉及多种行为时先按下表分组，保留需要共同执行的步骤。每拆一个文件，按原用例标题核对去向和运行环境。

| 原文件                       | 条数 | 原环境 | 建议拆分方式                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | ---: | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read-cache.test.ts`         |    6 | Node   | 前 4 条归 `src/lib/data` 的 `read-cache`，后 2 条归 `src/lib/supabase/ai` 的 `history-cache`。 [read-cache.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/data/__SPEC__/read-cache.test.ts)、[history-cache.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/supabase/ai/__SPEC__/history-cache.test.ts)                                                                                                                                                                                                   |
| `routes.test.ts`             |    4 | Node   | 前 3 条归 `src/routes` 的 `policy`，经历深链归同目录 `experience-target`。 [policy.test.ts](../../../../src/routes/__SPEC__/policy.test.ts)、[experience-target.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/routes/__SPEC__/experience-target.test.ts)                                                                                                                                                                                                                                  |
| `history-versions.test.ts`   |    5 | Node   | 快照规范化与摘要归 `src/lib/supabase/resume/history`，同步标识、日期分组归 `src/pages/history/utils`。 [snapshot.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/supabase/resume/history/__SPEC__/snapshot.test.ts)、[versions.test.ts](../../../../src/pages/history/utils/__SPEC__/versions.test.ts)                                                                                                                                                                                  |
| `mobile-retention.test.ts`   |    6 | jsdom  | 简历库缓存 3 条，经历路由、助手输入状态和工作台统计各 1 条。离线索引是简历库缓存用例的模拟依赖。 [cache.test.ts](https://github.com/506-FETL/resume/blob/a36ae726d6854c50d7882f62b7c1c114b6122d8d/src/store/resume-library/library/__SPEC__/cache.test.ts)、[experience.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/routes/__SPEC__/experience.test.ts)、[composer-slice.test.ts](https://github.com/506-FETL/resume/blob/f134771c7d1af1cfc30899c4ceabc2615f7d70df/src/store/assistant/__SPEC__/composer-slice.test.ts)、[resource-store.test.ts](../../../../src/pages/index/hooks/dashboard-insights/__SPEC__/resource-store.test.ts) |
| `preload-component.test.tsx` |    4 | jsdom  | 将独立加载器、Hook、延迟组件分别放到 `src/lib`、`src/hooks`、`src/components` 的对应模块。跨实现交接断言保留完整。 [preload-component.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/__SPEC__/preload-component.test.ts)、[use-preloaded-component.test.tsx](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/hooks/__SPEC__/use-preloaded-component.test.tsx)、[index.test.tsx](../../../../src/components/deferred-content/__SPEC__/index.test.tsx)                                                                      |
| `resume-import.test.ts`      |    8 | jsdom  | 解析与 HTML 转文本归 `src/lib/resume-import`，涉及 Edge 的原文行号和边界校验归 `tests/contracts/edge/resume-import`。 [parse.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/resume-import/__SPEC__/parse.test.ts)、[resume-import.test.ts](../../../../tests/contracts/edge/resume-import.test.ts)、[text.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/resume-import/__SPEC__/text.test.ts)                                                                                                               |
| `import-mapping.test.ts`     |   12 | jsdom  | 本地合并归 `src/lib/resume-import`，前后端字段约定归 `tests/contracts/edge/resume-import`，会话、网络、取消与回退归 `tests/integration/resume-import`。 [mapping.test.ts](https://github.com/506-FETL/resume/blob/5813fce6babc762318fc3080602eb5938f32d31c/src/lib/resume-import/__SPEC__/mapping.test.ts)、[organize.test.ts](../../../../tests/integration/resume-import/organize.test.ts)                                                                                                                                              |

## 3. 在根目录按职责归类的 12 个文件

从 `tests/unit/` 移到以下路径。搜索监测测试依赖 Node 脚本和临时文件，Edge 相关测试在 Node 侧验证公共约定。保留这些执行边界，避免向工具目录或函数发布目录引入前端测试依赖。

| 原文件                           | 条数 | 环境  | 建议目标目录                        | 验证内容                                         |
| -------------------------------- | ---: | ----- | ----------------------------------- | ------------------------------------------------ |
| `page-preload.test.tsx`          |    2 | jsdom | `tests/integration/routes/`         | 工作台和更新日志两页的路由预取交接               |
| `share-opening.test.tsx`         |    5 | jsdom | `tests/integration/share/`          | 路由预读、公开页挂载与请求接续                   |
| `shared-layout.test.tsx`         |    2 | jsdom | `tests/integration/motion/`         | Tabs 与共享布局标识的生命周期                    |
| `workspace-start-client.test.ts` |   17 | jsdom | `tests/integration/workspace/`      | 真实 Supabase SDK 与同域代理、会话续期、回退交接 |
| `search-discovery.test.ts`       |    7 | Node  | `tests/integration/search-monitor/` | 抓取记录、发现时间、前后版本和报告的联动         |
| `search-monitor.test.ts`         |    7 | Node  | `tests/integration/search-monitor/` | 统计、CSV 与报告生成，隔离临时文件               |
| `search-technical.test.ts`       |    8 | Node  | `tests/integration/search-monitor/` | 站点地图、机器人规则与搜索监测脚本               |
| `architecture.test.ts`           |    2 | Node  | `tests/contracts/engineering/`      | ESLint 页面依赖正反样本，联动 test:architecture  |
| `class-merge.test.ts`            |    1 | Node  | `tests/contracts/engineering/`      | 编译脚本输出与运行时类名合并结果一致             |
| `self-hosting.test.ts`           |    2 | Node  | `tests/contracts/engineering/`      | 文档、函数配置与命令清单一致                     |
| `comment-anchors.test.ts`        |    7 | Node  | `tests/contracts/edge/`             | 在 Node 校验 Edge 共用的批注投影和定位规则       |
| `share-comment-privacy.test.ts`  |    7 | Node  | `tests/contracts/edge/`             | 分享视图与评论接口对可见字段的约定               |

## 4. 浏览器测试按业务分组

表格列出基线版本中 `tests/browser/` 下全部 47 个 `*.spec.ts` 的第一轮归属，省略后缀。先整文件移动，测试针对的页面和浏览器环境不变。独立测试页直接充当被测界面的文件放在 `integration/`。只用测试页准备简历，随后操作正式路由的文件放在相应业务目录。

| 建议目录                               | 现有文件                                                                                                                                  | 文件数 | 用例数 |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -----: | -----: |
| `tests/browser/workspace/`             | `workspace`、`workspace-revisit`、`workspace-sections`                                                                                    |      3 |     12 |
| `tests/browser/library/`               | `library-flow`、`library-delete`、`library-gallery`、`resume-creation`、`drafts`                                                          |      5 |     16 |
| `tests/browser/editor/`                | `editor`、`editor-comments`、`editor-layout-checks`、`editor-sections`、`editor-entry-actions`、`editor-template-switch`、`mobile-motion` |      7 |     29 |
| `tests/browser/template/`              | `template-gallery`、`template-link`                                                                                                       |      2 |     15 |
| `tests/browser/optimize/`              | `optimize-actions`、`optimize-analysis`、`optimize-matching`、`optimize-workspace`、`resume-edit`、`resume-reference`、`resume-tools`     |      7 |     29 |
| `tests/browser/share/`                 | `share-center`、`share-settings`、`share-comments`、`share-history-flow`                                                                  |      4 |     16 |
| `tests/browser/history/`               | `history`、`history-layout`                                                                                                               |      2 |      6 |
| `tests/browser/tracker/`               | `tracker-flow`、`tracker-workspace`                                                                                                       |      2 |     11 |
| `tests/browser/experience/`            | `experience-library`、`experience-reader`                                                                                                 |      2 |     13 |
| `tests/browser/account/`               | `account-changelog`、`auth-flow`、`profile`                                                                                               |      3 |     15 |
| `tests/browser/guides/`                | `graduate-guide`                                                                                                                          |      1 |      2 |
| `tests/browser/journeys/`              | `journeys`、`routes`、`skeleton-layout`                                                                                                   |      3 |     24 |
| `tests/browser/integration/assistant/` | `assistant`、`cloud`、`create`                                                                                                            |      3 |     15 |
| `tests/browser/integration/library/`   | `offline-metadata`、`options`                                                                                                             |      2 |      6 |
| `tests/browser/integration/editor/`    | `pagination`                                                                                                                              |      1 |      2 |

第五批继续拆分两个文件。下表路径相对于 `tests/browser/`。

| 原文件                       | 现有文件与用例数                                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `history.spec.ts`            | [历史恢复与写入](../../../../tests/browser/integration/history/restore.spec.ts) 3 条，[版本对比](../../../../tests/browser/history/comparison.spec.ts) 2 条 |
| `share-history-flow.spec.ts` | [分享管理](../../../../tests/browser/share/management.spec.ts) 1 条，[首版与失败重试](../../../../tests/browser/history/first-version.spec.ts) 2 条         |

## 5. 生产包和离线报告

下表来源为基线版本中 `tests/smoke/` 的 21 个 `*.spec.ts`。前八组保留生产包入口。最后一行于第五批迁移。

| 建议目录                                    | 现有文件                                                                                                               | 文件数 | 用例数 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -----: | -----: |
| `tests/smoke/workspace/`                    | `workspace-start`、`workspace-startup`                                                                                 |      2 |     12 |
| `tests/smoke/library/`                      | `first-resume`、`library-loading`                                                                                      |      2 |     14 |
| `tests/smoke/editor/`                       | `editor-fonts`                                                                                                         |      1 |      2 |
| `tests/smoke/entry/`                        | `entry`、`mobile-entry`、`home-stability`                                                                              |      3 |     27 |
| `tests/smoke/navigation/`                   | `navigation-cost`、`return-cost`                                                                                       |      2 |     13 |
| `tests/smoke/public/`                       | `graduate-guide`、`guide-practice`、`jd-revision`、`public-guides`、`public-loading`、`public-tools`、`search-landing` |      7 |     45 |
| `tests/smoke/seo/`                          | `seo`、`template-seo`                                                                                                  |      2 |     11 |
| `tests/smoke/template/`                     | `template-viewer`                                                                                                      |      1 |      4 |
| `tests/browser/integration/search-monitor/` | `search-report`                                                                                                        |      1 |      4 |

`search-report.spec.ts` 在离线状态下用 `page.setContent` 渲染脚本生成的报告。迁入 [browser/integration/search-monitor](../../../../tests/browser/integration/search-monitor/search-report.spec.ts) 后，沿用原来的 30 秒上限，服务工作线程按开发配置禁用。原有的四种视口、断网和零请求断言全部保留。开发浏览器套件增加 4 条，生产包套件减少 4 条，两边合计仍为 343 条。

## 6. 文件移动之外的依赖

| 现有位置                                                                                   | 建议归属与核对项                                                                                                                                                        |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/browser/page.ts`                                                                    | `setupNetwork` 和 `signIn` 分别放在 `tests/support/playwright/network.ts` 和 `auth.ts`。`openAssistant`、`waitForAssistant`、`confirmChange` 放在浏览器助手测试页旁边。 |
| `tests/browser/template.ts`、`editor-example.ts`                                           | 开发与生产测试都用到，放在 `tests/support/playwright/`。模板假数据、网络应答和从示例创建简历的用户操作保留独立入口。                                                    |
| `assistant.html`、`assistant.tsx`、`options.html`、`options.tsx`、`pagination-heading.tsx` | 放在 `tests/browser/fixtures/` 的对应目录。成对迁移 HTML 与脚本，更新所有 URL、运行时导入和 `Window` 类型。允许先保持原路径，降低首批风险。                             |
| `cloud.ts`、`optimize-fixture.ts`、`share-center-data.ts` 等辅助文件                       | 先查调用方。单一业务使用的放到该业务目录，多个开发套件使用的放在 `tests/browser/fixtures/`。                                                                            |
| `tests/smoke/guide-links.ts`                                                               | 跟随公开页和 SEO 测试。若只有生产包使用，留在 `tests/smoke/` 内。                                                                                                       |
| `tests/database/`                                                                          | 保留 `run.mjs`、数据准备、事务断言和 SQL。保留本机专用数据库检查与独立命令。                                                                                            |

辅助文件没有独立用例数。收集清单一致只能证明测试仍被发现，浏览器动态资源、权限逻辑和真实数据库行为仍需在对应环境运行验证。
