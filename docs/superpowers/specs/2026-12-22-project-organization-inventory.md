# GResume 全仓结构扫描明细

配套阅读[项目文件组织方案](./2026-12-22-project-organization-design.md)。这是 2026-12-22 的工作树快照。先看目录职责、直接依赖和修改记录，再决定保留、拆分还是迁移。

## 1. 扫描范围与口径

- 以 `main` 上 `d5f250ac` 和扫描时未提交的内容为准，含本轮修复和测试，未包含这两份新文档。`git ls-files --cached --others --exclude-standard` 去重后只计磁盘上存在的文件，共 3,950 个。忽略依赖、构建产物和缓存。配置和工具目录做清单统计，未读取凭证内容。
- 用 TypeScript 语法树解析应用、服务端、构建、根配置、测试、Edge Functions 与邮件模板中的 2,613 个 JS/TS 系列实现文件。排除类型声明、编辑器和技能目录。跨目录引用按源文件的导入或重导出语句计，一句导入多个名字只算一次。仅类型语句单列，混合导入算静态。解析相对路径、前端别名、目录入口和服务端 JS 后缀对应的 TS 文件。
- 解析到 10,460 条仓库内部代码引用，含 8,357 条静态、1,778 条仅类型、323 条字面量动态导入和 2 条 require。12 处表达式导入、2 处 glob、非代码资源、构建生成的 JSON 和 SSR 产物另查。图中不含外部包、行内类型表达式、样式引用、字符串路径及运行时执行次数。没有据此推断未使用文件或实际下载体积。
- 前端源码只计 `src/**/*.{ts,tsx,mjs}`，剔除声明和 `__SPEC__`。包含助手和跟进两页的 219 个文件。共有 2,011 个文件、206,161 个物理行，657 个目录直接包含源码。覆盖率口径另见[覆盖率规格](./2026-12-22-frontend-coverage-design.md)。
- 修改频次取 `git log --no-merges --no-renames -n 100 --name-only`，从 `a437119a` 到 `d5f250ac`，提交日期 11 月 16 日至 12 月 22 日。命中目录及其子目录的提交计一次，含测试、删除与迁移。有 28 次提交涉及超过 50 个路径，同改可能来自批量格式化或同批发布。

## 2. 根目录清单

| 范围          | 文件 | 归属与处理                                                                      |
| ------------- | ---- | ------------------------------------------------------------------------------- |
| `src`         | 2386 | 前端、公开页与就近单测。下一节逐层展开。                                        |
| `docs`        | 519  | 规格 273、计划 159、superpowers 资源 58。保留历史链接，增加当前索引。           |
| `.agents`     | 295  | 项目技能。保持发现路径，排除业务依赖分析。                                      |
| `supabase`    | 291  | 函数 115、迁移 99、模板 66、数据库测试 10、配置 1。区分已执行迁移和可维护源码。 |
| `tests`       | 122  | 浏览器 66、生产冒烟 21、集成 9、契约 7、支持 6、数据库 5、覆盖 3、根级 5。      |
| `.impeccable` | 98   | 设计工具资源。保持工具管理。                                                    |
| `.github`     | 86   | 2 个工作流，另含本地协作工具配置。CI 与搜索监测分别维护。                       |
| `public`      | 84   | 指南 43（含 30 个预览文件）、邮件资源 26、许可 10、根级 5。路径属于对外 URL。   |
| `scripts`     | 30   | 根级 20、搜索监测 10。含 14 个 TS、13 个 MJS、2 份 CSS、1 个 Python 文件。      |
| `顶层`        | 24   | 入口 HTML、包与工具配置、锁文件、产品与协作约定。保持工具默认发现位置。         |
| `server`      | 7    | 服务端处理与测试，含工作台启动和原始文件读取。                                  |
| `.codex`      | 3    | 本地协作配置。                                                                  |
| `.vscode`     | 3    | 编辑器配置。                                                                    |
| `api`         | 2    | 部署入口工作台启动和原始文件读取。保持路由文件名。                              |

## 3. 前端全景

| src 下       | 源码 | 直接平铺 | 物理行 | 就近测试文件 | 触及提交 |
| ------------ | ---- | -------- | ------ | ------------ | -------- |
| `pages`      | 745  | 2        | 82,036 | 78           | 62       |
| `lib`        | 409  | 26       | 37,995 | 68           | 40       |
| `components` | 370  | 5        | 34,951 | 38           | 53       |
| `features`   | 247  | 0        | 27,660 | 34           | 37       |
| `store`      | 111  | 5        | 12,006 | 18           | 24       |
| `hooks`      | 34   | 27       | 2,059  | 7            | 9        |
| `guides`     | 34   | 24       | 4,087  | 4            | 6        |
| `home`       | 31   | 1        | 3,538  | 1            | 7        |
| `routes`     | 23   | 23       | 1,258  | 5            | 8        |
| `utils`      | 4    | 4        | 194    | 1            | 1        |
| 三个应用入口 | 3    | 3        | 377    | 1            | 24       |

三个应用入口指 `src/main.tsx`、`src/workspace-app.tsx`、`src/App.tsx`。全局样式、资源、MDX、声明等只计入根清单。此处的测试文件指 `__SPEC__` 内以 `.test.ts` 或 `.test.tsx` 结尾的文件。前端有 255 个就近测试文件，另有 13 个就近辅助文件。

### 前端静态依赖矩阵

行是发起方，列是被引用方。对角线为层内引用，点表示 0。仅统计前端内部 6,833 条静态引用，另有 1,610 条仅类型和 276 条动态引用。`app` 代表三个应用入口。

| 来自 / 指向 | pages | lib | components | features | store | hooks | guides | home | routes | utils | app |
| ----------- | ----- | --- | ---------- | -------- | ----- | ----- | ------ | ---- | ------ | ----- | --- |
| pages       | 1267  | 597 | 1017       | 185      | 275   | 221   | ·      | ·    | 21     | 37    | ·   |
| lib         | ·     | 814 | 6          | 9        | 29    | 1     | ·      | ·    | ·      | ·     | ·   |
| components  | ·     | 238 | 606        | 17       | 16    | 112   | ·      | ·    | 10     | ·     | ·   |
| features    | ·     | 131 | 214        | 359      | 42    | 53    | ·      | ·    | 1      | 4     | ·   |
| store       | ·     | 90  | 3          | 37       | 153   | ·     | ·      | ·    | ·      | 6     | ·   |
| hooks       | ·     | 7   | 1          | ·        | 8     | 8     | ·      | ·    | 1      | ·     | ·   |
| guides      | ·     | 3   | ·          | ·        | ·     | ·     | 58     | 4    | ·      | ·     | ·   |
| home        | ·     | 6   | ·          | ·        | ·     | 4     | 1      | 74   | ·      | ·     | ·   |
| routes      | ·     | 17  | 3          | 4        | 2     | 1     | ·      | ·    | 28     | ·     | ·   |
| utils       | ·     | ·   | ·          | ·        | ·     | ·     | ·      | ·    | ·      | 3     | ·   |
| app         | ·     | 6   | 12         | 1        | 2     | 2     | ·      | ·    | 5      | ·     | 1   |

### 按实际业务目录展开

下表按包含前端源码的直接子目录分组。仅含样式或其他资源的目录（如 `src/features/history`）计入文件清单，未列入代码依赖图。根级文件单列，含子目录的行统计整棵子树。根级测试归在当前模块根部。引用列只算前端静态跨出或进入该子树的语句，排除同一行内部引用。调用方按源码目录汇总，列出引用最多的两组。单测只计本目录及下级的 `*.test.ts(x)`，数字为零时仍可能由上级、集成或浏览器用例覆盖。

#### `src/pages`

| 目录              | 源码 | 行数   | 单测 | 入  | 出  | 主要外部调用方 |
| ----------------- | ---- | ------ | ---- | --- | --- | -------------- |
| `resume`          | 168  | 20,173 | 28   | 0   | 640 | —              |
| `tracker`         | 114  | 15,082 | 1    | 0   | 398 | —              |
| `assistant`       | 105  | 14,843 | 0    | 0   | 359 | —              |
| `optimize`        | 100  | 10,937 | 14   | 0   | 266 | —              |
| `history`         | 76   | 6,598  | 9    | 0   | 163 | —              |
| `share`           | 44   | 3,495  | 6    | 0   | 140 | —              |
| `index`           | 42   | 3,250  | 8    | 0   | 101 | —              |
| `template`        | 30   | 3,095  | 3    | 0   | 114 | —              |
| `experience`      | 26   | 2,620  | 4    | 0   | 93  | —              |
| `profile`         | 15   | 801    | 3    | 0   | 27  | —              |
| `changelog`       | 9    | 364    | 1    | 0   | 12  | —              |
| `reset-password`  | 8    | 512    | 1    | 0   | 16  | —              |
| `（根级文件）`    | 2    | 36     | 0    | 0   | 3   | —              |
| `forgot-password` | 2    | 68     | 0    | 0   | 5   | —              |
| `login`           | 2    | 73     | 0    | 0   | 8   | —              |
| `sign-up`         | 2    | 89     | 0    | 0   | 8   | —              |

#### `src/features`

| 目录                 | 源码 | 行数   | 单测 | 入  | 出  | 主要外部调用方                                    |
| -------------------- | ---- | ------ | ---- | --- | --- | ------------------------------------------------- |
| `resume-comments`    | 91   | 10,393 | 9    | 27  | 55  | pages/resume × 10、pages/assistant × 8            |
| `experience-sources` | 37   | 4,157  | 5    | 34  | 102 | pages/experience × 24、pages/assistant × 5        |
| `resume-creation`    | 33   | 3,893  | 5    | 9   | 117 | pages/index × 3、pages/optimize × 2               |
| `share`              | 23   | 2,777  | 4    | 23  | 88  | pages/share × 18、components/page-skeletons × 2   |
| `feature-guides`     | 17   | 2,652  | 1    | 0   | 27  | —                                                 |
| `resume-preview`     | 11   | 1,178  | 4    | 8   | 23  | pages/resume × 4、routes × 3                      |
| `tracker`            | 10   | 1,167  | 3    | 85  | 3   | pages/tracker × 41、store/tracker × 31            |
| `first-resume`       | 7    | 271    | 2    | 10  | 9   | pages/resume × 6、components/resume × 2           |
| `template-catalog`   | 5    | 360    | 0    | 23  | 7   | pages/template × 16、features/resume-creation × 4 |
| `dashboard`          | 3    | 296    | 1    | 15  | 9   | pages/index × 11、components/page-skeletons × 2   |
| `optimization-tools` | 3    | 104    | 0    | 6   | 3   | pages/optimize × 6                                |
| `resume-options`     | 3    | 170    | 0    | 13  | 9   | features/share × 4、pages/share × 3               |
| `profile`            | 2    | 217    | 0    | 8   | 5   | pages/profile × 6、components/page-skeletons × 2  |
| `changelog`          | 1    | 14     | 0    | 0   | 0   | —                                                 |
| `optimize`           | 1    | 11     | 0    | 4   | 0   | pages/optimize × 3、components/page-skeletons × 1 |

#### `src/store`

| 目录                 | 源码 | 行数  | 单测 | 入  | 出  | 主要外部调用方                                         |
| -------------------- | ---- | ----- | ---- | --- | --- | ------------------------------------------------------ |
| `tracker`            | 22   | 3,031 | 3    | 10  | 42  | pages/tracker × 7、lib/ai × 2                          |
| `resume-library`     | 20   | 2,156 | 4    | 28  | 32  | pages/resume × 20、features/resume-creation × 3        |
| `resume`             | 19   | 2,023 | 3    | 114 | 24  | pages/resume × 82、lib/collaboration × 5               |
| `share`              | 12   | 1,048 | 1    | 33  | 10  | pages/share × 20、features/share × 9                   |
| `assistant`          | 10   | 1,203 | 3    | 32  | 5   | pages/assistant × 28、components/page-skeletons × 2    |
| `experience-sources` | 8    | 731   | 1    | 29  | 6   | features/experience-sources × 11、pages/experience × 9 |
| `jd-variant`         | 8    | 634   | 1    | 5   | 10  | components/jd-variant × 2、pages/resume × 2            |
| `（根级文件）`       | 5    | 311   | 0    | 118 | 4   | pages/assistant × 27、pages/resume × 14                |
| `resume-template`    | 5    | 706   | 2    | 17  | 11  | pages/template × 8、pages/history × 2                  |
| `resume-creation`    | 2    | 163   | 0    | 2   | 6   | features/resume-creation × 1、pages/template × 1       |

#### `src/components`

| 目录                  | 源码 | 行数   | 单测 | 入   | 出  | 主要外部调用方                                             |
| --------------------- | ---- | ------ | ---- | ---- | --- | ---------------------------------------------------------- |
| `ui`                  | 113  | 12,713 | 13   | 1022 | 132 | pages/resume × 208、pages/tracker × 156                    |
| `resume`              | 38   | 3,659  | 4    | 40   | 48  | pages/resume × 7、pages/share × 7                          |
| `tiptap-ui`           | 38   | 4,820  | 2    | 10   | 122 | components/tiptap-templates × 10                           |
| `tiptap-icons`        | 35   | 1,122  | 0    | 43   | 0   | components/tiptap-ui × 39、components/tiptap-templates × 3 |
| `ai-rewrite`          | 19   | 1,406  | 1    | 1    | 17  | lib/llm × 1                                                |
| `jd-variant`          | 19   | 2,482  | 3    | 10   | 71  | pages/resume × 3、store/jd-variant × 3                     |
| `tiptap-ui-primitive` | 18   | 587    | 0    | 39   | 9   | components/tiptap-ui × 33、components/tiptap-templates × 3 |
| `page-skeletons`      | 12   | 1,504  | 0    | 43   | 60  | components/route-skeleton × 11、pages/history × 5          |
| `dashboard`           | 11   | 755    | 2    | 7    | 46  | components/layout × 6、pages/assistant × 1                 |
| `tiptap-node`         | 9    | 695    | 1    | 2    | 4   | lib/collaboration × 2                                      |
| `animate-ui`          | 8    | 1,070  | 1    | 1    | 10  | components/dashboard × 1                                   |
| `quota`               | 8    | 619    | 2    | 4    | 26  | components/dashboard × 1、components/page-skeletons × 1    |
| `layout`              | 6    | 397    | 0    | 42   | 16  | components/page-skeletons × 9、src × 3                     |
| `（根级文件）`        | 5    | 438    | 2    | 9    | 11  | src × 2、components/ui × 2                                 |
| `auth-form`           | 5    | 497    | 0    | 6    | 12  | pages/login × 2、pages/sign-up × 2                         |
| `auth-session`        | 3    | 34     | 0    | 2    | 3   | src × 2                                                    |
| `loading-ui`          | 3    | 167    | 0    | 0    | 3   | —                                                          |
| `motion`              | 3    | 206    | 1    | 107  | 4   | pages/tracker × 25、pages/resume × 19                      |
| `ai`                  | 2    | 329    | 1    | 0    | 4   | —                                                          |
| `deferred-dialog`     | 2    | 215    | 1    | 15   | 6   | pages/history × 3、pages/resume × 3                        |
| `diff`                | 2    | 170    | 1    | 2    | 2   | pages/assistant × 2                                        |
| `job-context`         | 2    | 157    | 1    | 4    | 13  | pages/resume × 2、pages/history × 1                        |
| `tiptap-templates`    | 2    | 377    | 1    | 3    | 20  | pages/optimize × 1、pages/resume × 1                       |
| `auth-required`       | 1    | 61     | 0    | 1    | 6   | src × 1                                                    |
| `deferred-content`    | 1    | 104    | 1    | 42   | 7   | pages/resume × 7、pages/optimize × 6                       |
| `forms`               | 1    | 55     | 0    | 0    | 2   | —                                                          |
| `loading-skeleton`    | 1    | 153    | 0    | 71   | 2   | pages/resume × 13、components/page-skeletons × 10          |
| `page-loading`        | 1    | 20     | 0    | 2    | 2   | components/route-skeleton × 1、pages/reset-password × 1    |
| `route-skeleton`      | 1    | 99     | 0    | 7    | 17  | pages/resume × 2、src × 1                                  |
| `workspace-intro`     | 1    | 40     | 0    | 3    | 0   | components/auth-required × 1、features/first-resume × 1    |

#### `src/lib`

| 目录                     | 源码 | 行数  | 单测 | 入  | 出  | 主要外部调用方                                                |
| ------------------------ | ---- | ----- | ---- | --- | --- | ------------------------------------------------------------- |
| `supabase`               | 63   | 6,296 | 11   | 182 | 58  | pages/assistant × 25、pages/history × 21                      |
| `ai`                     | 49   | 5,330 | 10   | 48  | 47  | pages/assistant × 42、store/assistant × 3                     |
| `resume-template`        | 49   | 4,473 | 4    | 96  | 21  | components/resume × 22、lib/supabase × 15                     |
| `collaboration`          | 48   | 4,068 | 6    | 12  | 14  | pages/resume × 10、components/tiptap-templates × 2            |
| `schema`                 | 31   | 2,004 | 2    | 95  | 0   | pages/resume × 25、lib/resume-template × 16                   |
| `（根级文件）`           | 26   | 1,530 | 4    | 613 | 12  | components/ui × 95、pages/resume × 78                         |
| `automerge`              | 24   | 2,014 | 4    | 9   | 18  | store/resume × 3、lib/collaboration × 2                       |
| `experience-sources`     | 24   | 1,805 | 5    | 29  | 14  | features/experience-sources × 12、pages/assistant × 6         |
| `ats`                    | 22   | 1,954 | 3    | 26  | 0   | pages/optimize × 21、components/resume × 1                    |
| `resume-checks`          | 19   | 1,997 | 4    | 11  | 4   | pages/resume × 5、pages/optimize × 4                          |
| `resume-import`          | 18   | 1,847 | 6    | 29  | 5   | features/resume-creation × 11、pages/optimize × 5             |
| `offline-resume-manager` | 12   | 1,535 | 3    | 36  | 16  | store/resume-library × 7、lib/ai × 5                          |
| `llm`                    | 7    | 1,045 | 1    | 10  | 6   | components/ai-rewrite × 2、components/jd-variant × 2          |
| `resume-preparation`     | 6    | 903   | 1    | 28  | 8   | pages/resume × 9、features/resume-creation × 8                |
| `tiptap-utils`           | 5    | 559   | 1    | 29  | 3   | components/tiptap-ui × 20、components/tiptap-ui-primitive × 7 |
| `auth`                   | 3    | 131   | 1    | 20  | 1   | routes × 5、pages/reset-password × 3                          |
| `data`                   | 2    | 140   | 2    | 4   | 0   | features/resume-options × 2、lib/supabase × 1                 |
| `utils`                  | 1    | 364   | 0    | 1   | 1   | pages/assistant × 1                                           |

#### `src/hooks`

| 目录           | 源码 | 行数  | 单测 | 入  | 出  | 主要外部调用方                        |
| -------------- | ---- | ----- | ---- | --- | --- | ------------------------------------- |
| `（根级文件）` | 27   | 1,566 | 5    | 394 | 16  | pages/resume × 63、pages/tracker × 51 |
| `collab`       | 7    | 493   | 2    | 3   | 4   | hooks × 1、lib/automerge × 1          |

#### `src/home`

| 目录           | 源码 | 行数  | 单测 | 入  | 出  | 主要外部调用方       |
| -------------- | ---- | ----- | ---- | --- | --- | -------------------- |
| `components`   | 28   | 3,119 | 0    | 7   | 5   | home × 4、guides × 3 |
| `hooks`        | 2    | 258   | 1    | 2   | 3   | home × 2             |
| `（根级文件）` | 1    | 161   | 0    | 1   | 9   | guides × 1           |

#### `src/guides`

| 目录           | 源码 | 行数  | 单测 | 入  | 出  | 主要外部调用方       |
| -------------- | ---- | ----- | ---- | --- | --- | -------------------- |
| `（根级文件）` | 24   | 2,844 | 2    | 2   | 11  | guides × 1、home × 1 |
| `samples`      | 5    | 622   | 0    | 5   | 0   | guides × 5           |
| `tools`        | 5    | 621   | 2    | 1   | 3   | guides × 1           |

#### `src/routes`

| 目录           | 源码 | 行数  | 单测 | 入  | 出  | 主要外部调用方            |
| -------------- | ---- | ----- | ---- | --- | --- | ------------------------- |
| `（根级文件）` | 23   | 1,258 | 5    | 38  | 27  | src × 5、pages/resume × 5 |

#### `src/utils`

| 目录           | 源码 | 行数 | 单测 | 入  | 出  | 主要外部调用方                          |
| -------------- | ---- | ---- | ---- | --- | --- | --------------------------------------- |
| `（根级文件）` | 4    | 194  | 1    | 47  | 0   | pages/assistant × 12、pages/history × 7 |

## 4. 直接包含至少 12 个源码文件的全部目录

12 仅为本次报告的展示范围。下列 24 个目录都已检查，目录深度和文件数不设硬门槛。先按职责、同改关系和运行环境决定取舍。

| 相对 src 的目录                                            | 直属源码 | 触及提交 | 建议                                                                                                                   |
| ---------------------------------------------------------- | -------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `components/ui`                                            | 63       | 16       | 保留基础控件和生成路径。收回 sidebar/mobile-sidebar 对具体导航的引用，由工作台外壳注入。                               |
| `components/tiptap-icons`                                  | 35       | 0        | 保留一图一文件，按需引入。按图形分类会增加查找成本。                                                                   |
| `hooks`                                                    | 27       | 9        | 保留 use-debounce、use-mobile 等通用钩子。配额、更新日志和模板查询随消费方归位，协作纯操作移出 hooks。                 |
| `lib`                                                      | 26       | 40       | 分清领域规则、传输与浏览器工具。优先合并 job-context 系列的归属，保留 cn 的高频导入路径。                              |
| `guides`                                                   | 24       | 6        | 依栏目划分，根级只保留静态入口和轻量导航。逐项路径见主方案。                                                           |
| `routes`                                                   | 23       | 8        | 先保留 page-entry、policy、visit。编辑器准备与工具栏聚为一组，首份简历与简历库入口保持各自按需加载。                   |
| `lib/ai/agent`                                             | 21       | 6        | 分离上下文预算与压缩、证据与引用、工具调度、运行循环。工具注册副作用只放明确启动入口。                                 |
| `lib/supabase/resume`                                      | 21       | 21       | 沿用已有 history、share、variant 子域，新增列表摘要、模板读写时按消费链归组。避免把查询经总入口捆绑。                  |
| `features/resume-comments/components`                      | 17       | 3        | 分为线程列表及详情、输入及状态、选区及高亮、面板装配。comment-tree 入口与实现统一归属。                                |
| `pages/assistant/hooks`                                    | 16       | 10       | 按画布、会话读取、输入与上传归组。保持页面私有和已有流式发送边界。                                                     |
| `pages/resume/editor/hooks`                                | 16       | 6        | 按文档加载、纸面定位、协作广播、模板会话归组。订阅在原生命周期释放。                                                   |
| `lib/schema/resume/form`                                   | 15       | 0        | 保留一栏一份 schema。跨端数据字段和持久化顺序不变。                                                                    |
| `pages/assistant/hooks/use-chat-stream`                    | 15       | 7        | 保留单个会话控制入口，将发送准备、响应读取、历史压缩和排队操作分组。先固化中断和恢复行为。                             |
| `store/tracker/workflow-save`                              | 15       | 1        | 分别组织写入命令、列表合并和计数、草稿与运行时。保留每个目标的写入顺序。                                               |
| `lib/resume-template/declarative`                          | 13       | 2        | 解析和校验、样式值与样式属性分开。保留分包前缀及模板验证错误定位。                                                     |
| `lib/resume-template/source`                               | 13       | 2        | 按目录数据、资源传输与缓存、资源校验归组。保持版本与缓存身份。                                                         |
| `store/resume-library`                                     | 13       | 5        | 以现有 library/ 为基准厘清查询、缓存、失效和同步。分清 library-cache 维护的索引结构和 library/cache 负责的加载与复用。 |
| `components/page-skeletons`                                | 12       | 27       | 保留按页面轻量占位的目录。不可为了就近把路由首屏依赖搬进懒加载页面。                                                   |
| `features/experience-sources/original-preview`             | 12       | 11       | 按 PDF、表格、DOCX、图片各自聚合。PDF 引擎加载器供底层和展示层共享，保持动态导入。                                     |
| `lib/collaboration/richtext`                               | 12       | 0        | 区分 Yjs 文档与传输、富文本扩展、光标与钩子。编辑器适配不进入持久化内核。                                              |
| `lib/collaboration/session/store`                          | 12       | 1        | 按主持人、访客、成员与会话结束归组。保留单个会话实例和退出清理。                                                       |
| `lib/experience-sources`                                   | 12       | 6        | 围绕上传、元数据读取、文件解析与 worker 边界整理。服务端可复用的格式定义独立验证。                                     |
| `lib/offline-resume-manager`                               | 12       | 13       | 数据库、摘要索引、快照读写、备份迁移分组。保留 IndexedDB 名称、版本和事务范围。                                        |
| `pages/optimize/components/advanced-tools/job-description` | 12       | 6        | 本页保留分析、对比、结果展示与入口弹层。跨端共享的岗位版变更规则放 lib/jd-variant。                                    |

另有 42 个前端文件达到 350 行，其中 12 个达到 390 行，无文件超过 400 行。优先在相关需求触及时拆职责。

| 文件                                                                     | 行数 |
| ------------------------------------------------------------------------ | ---- |
| `src/lib/ai/agent/agent-loop/run-agent.ts`                               | 400  |
| `src/pages/tracker/components/drawer/index.tsx`                          | 399  |
| `src/lib/llm/index.ts`                                                   | 397  |
| `src/pages/tracker/components/drawer/contacts/index.tsx`                 | 397  |
| `src/pages/tracker/components/drawer/submission-list/index.tsx`          | 395  |
| `src/pages/optimize/components/advanced-tools/job-description/index.tsx` | 394  |
| `src/lib/automerge/collaboration/supabase-network-adapter/adapter.ts`    | 393  |
| `src/pages/resume/editor/hooks/use-resume-loader/loader.ts`              | 393  |
| `src/pages/resume/editor/components/forms/skill-specialty/index.tsx`     | 392  |
| `src/features/experience-sources/upload-dialog/index.tsx`                | 391  |
| `src/features/resume-creation/hooks/use-creation-flow/flow.ts`           | 391  |
| `src/lib/resume-import/mapping/merge-mapping.ts`                         | 390  |

## 5. 依赖问题的定位依据

### 反向引用与跨运行环境引用

以下是筛出的具体路径，既包含需要调整的导入，也包含需要保留并保护的共享契约。例如从浏览器读取无副作用的字段定义可以合理，直接依赖服务端处理器则需要阻止。

| 引用方                                                        | 目标                                                                                | 种类   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------ |
| `server/experience-file-view/handler.mjs`                     | `src/lib/experience-sources/file-view/office-format.mjs`                            | 静态   |
| `server/workspace-start.ts`                                   | `src/lib/supabase/dashboard-query.ts`                                               | 静态   |
| `src/features/experience-sources/original-preview/index.tsx`  | `supabase/functions/shared/experience-file-formats.ts`                              | 静态   |
| `src/features/experience-sources/original-preview/prepare.ts` | `supabase/functions/shared/experience-file-formats.ts`                              | 静态   |
| `src/features/experience-sources/source-icon/file-mark.ts`    | `supabase/functions/shared/experience-file-formats.ts`                              | 静态   |
| `src/features/resume-comments/anchors/document.ts`            | `supabase/functions/shared/resume-comment-core.ts`                                  | 静态   |
| `src/features/resume-comments/anchors/document.ts`            | `supabase/functions/shared/resume-comment-core.ts`                                  | 仅类型 |
| `src/features/resume-comments/anchors/graphemes.ts`           | `supabase/functions/shared/resume-comment-core.ts`                                  | 静态   |
| `src/features/resume-comments/anchors/projection.ts`          | `supabase/functions/shared/resume-comment-core.ts`                                  | 静态   |
| `src/features/resume-comments/anchors/projection.ts`          | `supabase/functions/shared/resume-comment-core.ts`                                  | 仅类型 |
| `src/features/resume-comments/anchors/relocate.ts`            | `supabase/functions/shared/resume-comment-core.ts`                                  | 静态   |
| `src/features/resume-comments/anchors/types.ts`               | `supabase/functions/shared/resume-comment-core.ts`                                  | 仅类型 |
| `src/lib/ai/tools/crud/job-actions.ts`                        | `src/features/tracker/account-scope.ts`                                             | 静态   |
| `src/lib/ai/tools/tracker.ts`                                 | `src/features/tracker/status.ts`                                                    | 静态   |
| `src/lib/ai/tools/tracker.ts`                                 | `src/features/tracker/account-scope.ts`                                             | 静态   |
| `src/lib/automerge/document/manager.ts`                       | `src/hooks/collab/apply-write-ops.ts`                                               | 静态   |
| `src/lib/collaboration/richtext/collab-extensions.ts`         | `src/components/tiptap-node/horizontal-rule-node/horizontal-rule-node-extension.ts` | 静态   |
| `src/lib/collaboration/richtext/collab-extensions.ts`         | `src/components/tiptap-node/image-upload-node/image-upload-node-extension.ts`       | 静态   |
| `src/lib/experience-sources/api.ts`                           | `supabase/functions/shared/experience-source-contract.ts`                           | 静态   |
| `src/lib/experience-sources/const.ts`                         | `supabase/functions/shared/experience-source-contract.ts`                           | 静态   |
| `src/lib/experience-sources/file-view/pdf.ts`                 | `src/features/experience-sources/original-preview/pdf-engine.ts`                    | 静态   |
| `src/lib/experience-sources/types.ts`                         | `supabase/functions/shared/experience-source-contract.ts`                           | 仅类型 |
| `src/lib/experience-sources/types.ts`                         | `supabase/functions/shared/experience-source-contract.ts`                           | 仅类型 |
| `src/lib/job-context.ts`                                      | `src/features/tracker/account-scope.ts`                                             | 静态   |
| `src/lib/llm/index.ts`                                        | `src/components/ai-rewrite/const.ts`                                                | 静态   |
| `src/lib/offline-resume-manager/variants.ts`                  | `src/components/jd-variant/utils/apply-changes.ts`                                  | 静态   |
| `src/lib/resume-import/mapping/merge-mapping.ts`              | `supabase/functions/shared/resume-import-contract.ts`                               | 静态   |
| `src/lib/resume-import/mapping/source-fields.ts`              | `supabase/functions/shared/resume-import-contract.ts`                               | 仅类型 |
| `src/lib/resume-import/organize.ts`                           | `supabase/functions/shared/resume-import-contract.ts`                               | 静态   |
| `src/lib/resume-import/parse/experience.ts`                   | `supabase/functions/shared/resume-import-contract.ts`                               | 仅类型 |
| `src/lib/resume-import/types.ts`                              | `supabase/functions/shared/resume-import-contract.ts`                               | 仅类型 |
| `src/lib/schema/resume/entry-id.ts`                           | `supabase/functions/shared/resume-comment-core.ts`                                  | 静态   |
| `src/lib/supabase/resume/company/mutations.ts`                | `src/features/tracker/workflow.ts`                                                  | 静态   |
| `src/lib/supabase/resume/company/queries.ts`                  | `src/features/tracker/workflow.ts`                                                  | 静态   |
| `src/lib/supabase/resume/share/release-source.ts`             | `src/features/resume-comments/anchors/document.ts`                                  | 静态   |
| `src/lib/supabase/resume/share/release-source.ts`             | `src/features/resume-comments/api/client.ts`                                        | 静态   |
| `src/lib/supabase/resume/share/release-source.ts`             | `supabase/functions/shared/resume-share-redaction.ts`                               | 静态   |
| `src/lib/supabase/resume/variant/mutations.ts`                | `src/components/jd-variant/utils/apply-changes.ts`                                  | 静态   |
| `src/lib/utils/tool-icons.tsx`                                | `src/components/ui/icons.tsx`                                                       | 静态   |
| `src/pages/experience/components/source-detail/index.tsx`     | `supabase/functions/shared/experience-file-formats.ts`                              | 静态   |
| `src/store/jd-variant/generate/model-timeout.ts`              | `supabase/functions/llm-proxy/constants.ts`                                         | 静态   |
| `src/store/jd-variant/generate/run-generation.ts`             | `src/components/jd-variant/const.ts`                                                | 静态   |
| `src/store/jd-variant/generate/run-generation.ts`             | `src/components/jd-variant/utils/editable-view.ts`                                  | 静态   |
| `src/store/jd-variant/generate/run-generation.ts`             | `src/components/jd-variant/utils/parse-response.ts`                                 | 静态   |
| `supabase/functions/experience-sources/files.ts`              | `supabase/functions/job-submissions/files.ts`                                       | 静态   |
| `supabase/functions/job-profile/index.ts`                     | `supabase/functions/resume-import/core.ts`                                          | 静态   |
| `supabase/functions/llm-proxy/file-upload.ts`                 | `supabase/functions/experience-sources/constants.ts`                                | 静态   |

### 循环与同名路径

对前端 6,833 条静态引用计算强连通分量。共 11 组多文件环，每组均为下列目录的 `index.tsx` 与同名实现文件直接互引。层间双向引用不一定形成文件级环。这项检查无法判断是否发生运行时故障。

在 `src/components/tiptap-ui/` 下依次为 `blockquote-button`、`code-block-button`、`color-highlight-button`、`heading-button`、`heading-dropdown-menu`、`image-upload-button`、`link-popover`、`list-button`、`mark-button`、`text-align-button`、`undo-redo-button`。

另有 16 处源码文件与同名子目录并存。此现象本身可以合法，迁移时需确认旧入口的解析规则、公开名字和内部实际导入。

- `src/features/resume-comments` 下有 `api/cache.ts`、`api/client.ts`、`api/performance.ts`、`components/comment-tree.tsx`、`hooks/use-comment-actions.ts`、`hooks/use-comment-realtime.ts`、`store/create-store.ts`。

- `src/guides` 下有 `samples.ts`。

- `src/lib/ats` 下有 `assessment-input.ts`、`result.ts`。

- `src/lib/resume-template` 下有 `declarative/schema.ts`。

- `src/lib` 下有 `utils.ts`。

- `src/pages/assistant` 下有 `store.ts`。

- `src/pages/optimize` 下有 `store.ts`。

- `src/pages/share` 下有 `store.ts`。

- `src/pages/template` 下有 `store.ts`。

### 近 100 次非合并提交的同改记录

| 目录或文件 A                      | B                                    | 改 A | 改 B | 两者同改 |
| --------------------------------- | ------------------------------------ | ---- | ---- | -------- |
| `src/guides`                      | `scripts`                            | 6    | 16   | 5        |
| `src/guides`                      | `public/guides`                      | 6    | 5    | 4        |
| `src/guides`                      | `src/home`                           | 6    | 7    | 4        |
| `src/pages/index`                 | `src/components/dashboard`           | 19   | 16   | 10       |
| `src/pages/resume`                | `src/store/resume-library`           | 28   | 5    | 5        |
| `src/pages/resume`                | `src/components/page-skeletons`      | 28   | 27   | 12       |
| `src/pages/resume`                | `src/pages/index`                    | 28   | 19   | 15       |
| `src/features/resume-comments`    | `supabase/functions/resume-comments` | 5    | 3    | 2        |
| `src/features/experience-sources` | `src/lib/experience-sources`         | 17   | 6    | 5        |
| `src/main.tsx`                    | `scripts/build-seo.mjs`              | 19   | 7    | 5        |
| `src/App.tsx`                     | `src/main.tsx`                       | 16   | 19   | 12       |
| `src/pages/optimize`              | `src/pages/assistant`                | 17   | 17   | 9        |

## 6. 服务端与部署单元

| 函数目录                                  | 文件 | 物理行 | 跨目录静态入 | 跨目录静态出 |
| ----------------------------------------- | ---- | ------ | ------------ | ------------ |
| `supabase/functions/resume-comments`      | 29   | 4,578  | 0            | 40           |
| `supabase/functions/shared`               | 27   | 2,946  | 102          | 0            |
| `supabase/functions/llm-proxy`            | 17   | 1,845  | 1            | 6            |
| `supabase/functions/experience-sources`   | 16   | 1,465  | 1            | 8            |
| `supabase/functions/resume-share`         | 12   | 1,455  | 0            | 16           |
| `supabase/functions/job-submissions`      | 5    | 715    | 0            | 3            |
| `supabase/functions/resume-import`        | 3    | 616    | 1            | 5            |
| `supabase/functions/backend-ops-monitor`  | 2    | 415    | 0            | 4            |
| `supabase/functions/github-stars-refresh` | 2    | 374    | 0            | 4            |
| `supabase/functions/job-profile`          | 2    | 249    | 0            | 4            |

生产代码共有 88 条从其他函数到 shared 的静态引用。跨函数私有引用另有两条，见上表路径明细。保留每个部署入口与已有迁移时间戳。13 套邮件模板共 65 个 MJS，继续按模板独立维护，生成的 HTML 不计入源码。

## 7. 复核方法与局限

1. 对同一工作树执行 `git ls-files --cached --others --exclude-standard -z`，按根目录、后缀及测试目录分组。物理行数含注释和空行，末尾单个换行不多算一行。
2. 按第一节口径用 TypeScript 的 `createSourceFile` 遍历导入、重导出和函数调用。按路径解析后分开统计静态、仅类型和动态。对静态图用 Tarjan 算法取含多个节点的强连通分量。
3. 抓取构建脚本、工作流、Vite 配置、公开 CSS、浏览器拦截规则中的字符串路径，配合真实构建和页面验收。确认计算型导入和生成文件由相应入口加载。
4. 基线反映当时的本地文件组织。执行重构前重新扫描，遇到新目录按实际使用者判断。扫描不等同于逐行代码审计、生产网络分析或仓库所有路径的删除许可。
