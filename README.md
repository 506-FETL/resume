<div align="center">

<a href="https://www.506resume.cc/workspace">
  <img src="./docs/assets/readme/gresume.png" alt="GResume" width="76" />
</a>

<h1>GResume</h1>

<p>
  <strong>开源的、以岗位为中心的个人求职与简历工作台</strong>
</p>

<p>
  把真实经历整理为针对不同岗位的简历版本，在浏览器里所见即所得地完成确定性 A4 排版与导出，<br />
  并用可控的 AI 改写、场景化分享、多人实时协作与投递跟进，接住每一次面试。
</p>

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2563eb?style=flat-square" alt="MIT License" /></a>
  <a href="https://github.com/506-FETL/resume/actions/workflows/ci.yml"><img src="https://github.com/506-FETL/resume/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/506-FETL/resume/actions/workflows/self-host.yml"><img src="https://github.com/506-FETL/resume/actions/workflows/self-host.yml/badge.svg" alt="Self-Host Verify" /></a>
  <a href="https://github.com/506-FETL/resume/releases"><img src="https://img.shields.io/github/v/release/506-FETL/resume?style=flat-square&color=111827&display_name=tag" alt="Latest Release" /></a>
</p>

<p>
  <strong><a href="https://www.506resume.cc/workspace">立即在线使用（无需注册）</a></strong>
  &nbsp;·&nbsp;
  <a href="https://www.506resume.cc/resume-templates">模板画廊</a>
  &nbsp;·&nbsp;
  <a href="https://www.506resume.cc/jd-match">本地 JD 匹配</a>
  &nbsp;·&nbsp;
  <a href="#本地运行与自托管">一键自托管</a>
  &nbsp;·&nbsp;
  <a href="https://www.506resume.cc/changelog">更新日志</a>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
</p>

<br />

<a href="https://www.506resume.cc/workspace">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/editor-mobile.webp" />
    <img src="./docs/assets/readme/screenshots/editor.webp" alt="GResume 编辑器：左侧实时 A4 分页预览，右侧结构化表单与排版检查面板" width="100%" />
  </picture>
</a>

</div>

---

<p align="center">
  <a href="#为什么是-gresume">为什么是 GResume</a> &nbsp;·&nbsp;
  <a href="#核心能力一览">核心能力</a> &nbsp;·&nbsp;
  <a href="#界面与模板展示">界面与模板</a> &nbsp;·&nbsp;
  <a href="#技术栈">技术栈</a> &nbsp;·&nbsp;
  <a href="#系统架构">系统架构</a> &nbsp;·&nbsp;
  <a href="#项目结构">项目结构</a> &nbsp;·&nbsp;
  <a href="#本地运行与自托管">本地运行与自托管</a> &nbsp;·&nbsp;
  <a href="#环境配置">环境配置</a> &nbsp;·&nbsp;
  <a href="#隐私与安全设计">隐私与安全</a> &nbsp;·&nbsp;
  <a href="#路线图">路线图</a> &nbsp;·&nbsp;
  <a href="#参与贡献">参与贡献</a>
</p>

---

## 为什么是 GResume

大多数简历工具只解决了一件事：**把一份通用简历填进模板，然后导出 PDF**。但真正投过十几个岗位的人都知道，痛点从来不在“画出一页纸”，而在投递前后不断失控的细节：

- 投前端、全栈、测试时反复改同一份底稿，最后电脑里躺着 `简历_最终版_真最终版_v4.pdf`，面试前根本记不清发给这家公司的是哪一版；
- 网页里预览明明刚好一页，导出 PDF 却把章节标题孤零零切到了第二页，或者中文字体回退导致整页行距崩坏；
- 让 AI 润色项目经历，模型张口就编出“性能优化 60%、转化率提升 300%”，面试一深挖直接露馅；
- 请朋友改简历只能在聊天软件里来回发截图，而发给招聘方的在线链接一旦自己后续继续改稿，对方看到的也跟着变了。

**GResume 从第一天起就按「真实求职工作流」设计**，而不是一个孤立的表单打印器：

| 真实求职场景 | 常见简历工具的局限 | GResume 的做法 |
| :--- | :--- | :--- |
| **一稿多投、按岗定制** | 手工复制多份文件，很快分不清主稿与变体 | 从基础简历按 JD **派生独立岗位副本**，互不污染，随时对比和恢复历史快照 |
| **A4 分页与 PDF 导出** | 依赖浏览器打印赌运气，常出现跨页裁切与缺字 | **确定性 A4 实时分页 + 中文字体按需分片**，预览与打印共用测量规则与布局校验 |
| **AI 辅助改写** | 一键生成黑盒覆盖，容易编造经历与假数字 | **先追问真实细节**，支持引用职业档案与岗位 JD，强制经过 **Diff 对比与人工确认**才写入 |
| **请人审阅 vs. 正式投递** | 所有分享共用一条链接，改稿与投递互相打架 | 明确区分**动态审阅链接**（划词批注 + 实时协作）与**固定投递快照**（冻结不可变 + 隐私脱敏） |
| **投后跟进与面试准备** | 导出完就结束，面试前还得翻邮箱找附件 | **岗位看板串联全流程**：记录实际投递版本或外部原件、面试轮次、联系人与下一步安排 |
| **离线体验与隐私掌控** | 必须注册登录，甚至强制把简历上传到远端服务器 | **免登录本地即写**（IndexedDB + JSON 备份），基础体检与 JD 关键词匹配 100% 浏览器本地运行 |

```mermaid
flowchart LR
  A["1. 带入真实经历<br/>粘贴文本 / PDF / DOCX / 示例"] --> B["2. 明确目标岗位<br/>保存 JD 与岗位上下文"]
  B --> C["3. 定制与核对<br/>派生岗位副本 · 本地检查 · AI 确认改写"]
  C --> D["4. 导出与分享<br/>确定性 PDF / Word · 动态审阅 · 固定快照"]
  D --> E["5. 投递留档与跟进<br/>绑定实际提交原件 · 面试轮次与下一步"]
```

---

## 核心能力一览

| 模块 | 核心能力 | 使用门槛 |
| :--- | :--- | :--- |
| **结构化编辑与导入** | 粘贴旧简历或导入可提取文本的 PDF / DOCX，逐项核对不丢原文；支持离线 JSON 备份与还原 | 无需登录，打开即用 |
| **声明式模板与 A4 导出** | 10 套精选版式，正文、外观与**模板精确版本**分离绑定；实时显示分页断点，导出 PDF 或 Word 兼容文件（`.doc`） | 无需登录，打开即用 |
| **本地体检与 JD 匹配** | 浏览器本地检查错别字、时间矛盾、联系方式与示例残留；对照 JD 标出缺口并定位原句 | 无需登录，零上传 |
| **岗位副本与历史版本** | 为不同岗位生成独立定制副本，不改动原稿；完整历史版本时间线，支持逐行 Diff 对比与一键恢复 | 登录后云端同步 |
| **可控 AI 助手与职业档案** | 归档个人项目资料（支持 PDF / DOCX / 表格等原件预览），对话中引用简历、岗位与档案，逐条确认后才改写 | 登录后按额度使用 |
| **场景化分享与实时协作** | 「请人审阅」跟随保存更新并支持划词评论与 Automerge + Yjs 实时协作；「正式投递」冻结版本、支持密码/有效期/隐藏联系方式 | 登录后创建管理 |
| **求职看板与投递留档** | 按公司与岗位管理阶段、面试轮次、联系人与重点关注；记录实际投出的平台版本或外部原件，面试前一键找回 | 登录后云端同步 |

---

## 界面与模板展示

### 1. 工作台与多岗位副本

免登录即可在浏览器本地管理多份简历；登录后一键同步到云端，在工作台统一接续最近编辑、岗位变体与到期跟进。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/dashboard-mobile.webp" />
    <img src="./docs/assets/readme/screenshots/dashboard.webp" alt="GResume 工作台：统一管理本地与云端多份岗位简历" width="100%" />
  </picture>
</p>

### 2. 版本锁定的专业模板画廊

正文与模板精确版本独立绑定——官方更新版式时，你已经排好的历史简历和发出去的投递链接**永远不会被悄悄改版**。切换单双栏时，右侧实时标出跨页变化。

<table>
  <tr>
    <td align="center" width="25%">
      <a href="https://www.506resume.cc/resume-templates/navy-sidebar-resume">
        <img src="./public/guides/previews/navy-sidebar-resume-small.webp" alt="深蓝侧栏模板" width="100%" />
      </a>
      <br />
      <sub><strong>深蓝侧栏</strong> · 信息密集双栏</sub>
    </td>
    <td align="center" width="25%">
      <a href="https://www.506resume.cc/resume-templates/teal-timeline-resume">
        <img src="./public/guides/previews/teal-timeline-resume-small.webp" alt="青色时间轴模板" width="100%" />
      </a>
      <br />
      <sub><strong>青色时间轴</strong> · 清晰时间线</sub>
    </td>
    <td align="center" width="25%">
      <a href="https://www.506resume.cc/resume-templates/classic-ribbon-resume">
        <img src="./public/guides/previews/classic-ribbon-resume-small.webp" alt="经典缎带模板" width="100%" />
      </a>
      <br />
      <sub><strong>经典缎带</strong> · 稳重单栏结构</sub>
    </td>
    <td align="center" width="25%">
      <a href="https://www.506resume.cc/resume-templates/sky-cards-resume">
        <img src="./public/guides/previews/sky-cards-resume-small.webp" alt="晴空卡片模板" width="100%" />
      </a>
      <br />
      <sub><strong>晴空卡片</strong> · 轻盈现代卡片</sub>
    </td>
  </tr>
</table>

<p align="right">
  <a href="https://www.506resume.cc/resume-templates">浏览全部 10 套官方模板 →</a> &nbsp;·&nbsp;
  <a href="https://www.506resume.cc/resume-examples">查看不同岗位简历范例 →</a>
</p>

### 3. 有事实边界的 AI 协作画布

当你写下“根据反馈调整了操作流程”这样笼统的句子时，AI 助手不会替你编造数据，而是先追问你真实改了哪里、解决了什么问题，再结合你引用的简历、岗位 JD 和职业档案草拟修改。**所有改动必须经你核对差异并点击确认，才会写入正文。**

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/assistant-workspace-mobile.webp" />
    <img src="./docs/assets/readme/screenshots/assistant-workspace.webp" alt="GResume AI 助手与右侧实时画布预览" width="100%" />
  </picture>
</p>

### 4. 本地体检、JD 匹配与场景化分享

<table>
  <tr>
    <td width="58%" valign="top">
      <picture>
        <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/jd-match-mobile.webp" />
        <img src="./docs/assets/readme/screenshots/jd-match.webp" alt="本地 JD 关键词匹配，内容不上传、离开页面即清空" width="100%" />
      </picture>
      <p><strong>零上传本地检查与 JD 关键词核对</strong><br /><sub>所有核对在浏览器本地完成。定位未覆盖的岗位关键词，回到原句判断是漏写经历还是换了表述；评分仅作辅助参考，不伪装成录用概率。</sub></p>
    </td>
    <td width="42%" valign="top">
      <picture>
        <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/share-mobile.webp" />
        <img src="./docs/assets/readme/screenshots/share.webp" alt="场景化新建分享弹窗：区分请人审阅、正式投递与公开展示" width="100%" />
      </picture>
      <p><strong>用途分明的分享与实时批注</strong><br /><sub>「正式投递」锁定不可变快照，可设密码、有效期并按需隐藏手机号和邮箱；「请人审阅」支持划词评论与多人实时协作。</sub></p>
    </td>
  </tr>
</table>

---

## 技术栈

| 维度 | 核心选型 |
| :--- | :--- |
| **前端框架与构建** | React 19、TypeScript 5.9、Vite 7（自动分包 + WASM 插件 + SSR 公开页预渲染）、React Router 7 |
| **样式、组件与动效** | Tailwind CSS 4、Radix UI / shadcn/ui、Motion、GSAP、Lucide Icons |
| **富文本与实时协作** | Tiptap 3、Automerge 3（结构化表单与条目合并）、Yjs（9 处富文本与远端光标） |
| **状态与本地优先存储** | TanStack React Query 5、Zustand 5、IndexedDB（`idb`） |
| **文档解析与导出排版** | PDF.js、fflate、docx-preview、XLSX、DOMPurify、自研声明式 A4 分页引擎、中文字体子集分片（`fontkit` / `subset-font`） |
| **后端与数据平台** | Supabase（PostgreSQL + RLS + 事务 RPC + Auth + Storage + Realtime 私有频道 + 7 个 Deno Edge Functions） |
| **AI 接入层** | Vercel AI SDK 6 + `@ai-sdk/openai-compatible`（默认 DeepSeek，支持任意 OpenAI Chat Completions 兼容端点） |
| **质量与工程验证** | Vitest、Playwright（Chromium / WebKit + 生产包冒烟）、pgTAP、ESLint 架构边界规则 |

---

## 系统架构

GResume 在浏览器端承担编辑、声明式排版、A4 测量分页和本地离线存储；登录后由 Supabase 提供认证、云端持久化、历史版本、权限隔离和实时协同通道，模型调用与敏感隐私裁剪统一收敛在服务端 Edge Functions 中。

```mermaid
flowchart TB
  subgraph Browser["浏览器客户端 (React 19 + Vite 7)"]
    Public["公开站与免费工具<br/>首页 / 模板画廊 / 本地检查<br/>(零编辑器与 WASM 依赖)"]
    App["工作台与编辑器<br/>pages/ → modules/ 领域模块"]
    Layout["声明式模板引擎与 A4 分页<br/>中文字体按需分片 · 导出校验"]
    Collab["协作引擎<br/>Automerge (结构) + Yjs (富文本)"]
    IDB[("IndexedDB<br/>游客简历 / 本地草稿")]

    App --> Layout
    App --> Collab
    App <--> IDB
  end

  subgraph Supabase["Supabase 后端平台"]
    Auth["Auth<br/>PKCE / 邮件回调"]
    DB[("PostgreSQL + RLS<br/>简历 / 版本 / 分享 / 岗位 / 评论 / 额度")]
    RT["Realtime 私有频道<br/>collab:<sessionId> 与评论通知"]
    Storage[("Storage 私有/公开桶<br/>投递原件 / 职业档案 / 模板素材")]
    Edge["7 个 Deno Edge Functions<br/>llm-proxy · resume-share · resume-comments<br/>resume-import · job-profile · job-submissions · experience-sources"]
  end

  subgraph External["外部与同源扩展服务"]
    LLM["OpenAI 兼容模型服务<br/>(默认 DeepSeek)"]
    Office["/api/experience-file-view<br/>Office WASM 与中文字体预览"]
  end

  App <--> Auth
  App <--> DB
  Collab <--> RT
  App <--> Edge
  App --> Office
  Edge <--> DB
  Edge <--> Storage
  Edge <--> LLM
```

### 几个值得关注的设计取舍

- **三层前端架构与自动化边界护栏**：源码按 `modules/<领域>`、`pages/<页面>` 与外壳基础设施分层，模块不建大总出口（barrel-free）以保护按需分包，公开页与工作台/WASM 严格静态隔离。ESLint 与架构契约测试（`pnpm test:architecture`）自动校验循环依赖、页面私有边界和核心表访问限制。
- **Automerge + Yjs 双 CRDT 分工**：协作时 Automerge 负责整份简历的结构化字段与条目级（`entryId`）合并，Yjs 负责 9 处富文本与远端光标，统一通过 Supabase Realtime 私有频道 `collab:<sessionId>` 按行级权限鉴权同步；历史恢复或 AI 替换正文时在同一数据库事务内撤销旧会话。
- **正文、外观与模板版本彻底解耦**：简历仅记录绑定的精确模板版本号，升级官方模板不破坏既有简历与历史分享；预览、测量与打印共用同一套声明式渲染树和中文字体分片规则。

<details>
<summary><strong>深入阅读工程与设计文档</strong>（架构边界、模板引擎、PDF 实测与防回归清单）</summary>

- [项目目录与依赖边界](./docs/architecture.md) — 三层分层、协作协议、查询缓存与构建门禁
- [模板维护手册](./docs/resume-template-maintenance.md) — 声明式模板 Schema、版本策略、中文字体分片与打印验收
- [十套模板 PDF 导出实测](./docs/resume-pdf-comparison.md) — 真实分页、字体与背景图形对比记录
- [产品开发防回归清单](./docs/product-development-guardrails.md) — 数据一致性、编辑器性能、导出分页、安全与 AI 交互验收标准
- [测试与本地回归指南](./tests/README.md) — Vitest、Playwright、生产包冒烟、Office 预览与隔离 Postgres 测试

</details>

---

## 项目结构

```text
resume/
├── src/
│   ├── app/                  # 应用启动、登录门禁、布局外壳与路由骨架
│   ├── routes/               # 路由预加载与公开/应用分流策略
│   ├── modules/              # 13 个核心业务领域（contracts / domain / application / adapters / flows / store / ui）
│   │   ├── resume/           # 简历正文、离线 IndexedDB、历史版本与导入导出
│   │   ├── template/         # 声明式模板运行时、A4 测量分页与打印校验
│   │   ├── collaboration/    # Automerge + Yjs 实时协作会话与表单同步
│   │   ├── review/           # 划词原文锚定评论与断线恢复
│   │   ├── assistant/        # AI 助手 Agent 循环、上下文管理与写入确认桥接
│   │   ├── optimization/     # 简历检查、JD 匹配、ATS 诊断与岗位变体派生
│   │   ├── tracker/          # 公司与岗位流程、投递留档、面试轮次与跟进
│   │   ├── share/            # 动态审阅 / 固定投递链接与隐私脱敏控制
│   │   ├── experience/       # 职业档案库与多格式原件读取预览
│   │   └── identity | import | model | workspace/
│   ├── pages/                # 14 个路由页面（私有实现按页面边界严格隔离）
│   ├── guides/ & home/       # 静态预渲染官网、写作指南、范例与离线公开工具
│   └── components/ & lib/    # 共享 UI 组件、动效预设与底层传输封装
├── supabase/
│   ├── migrations/           # PostgreSQL Schema、RLS 策略与事务 RPC 迁移
│   ├── functions/            # 7 个 Deno Edge Functions 与共享契约（shared/）
│   └── tests/database/       # pgTAP 数据库权限与合约测试
├── api/ & server/            # 同源 Office 文件渲染接口（LibreOffice WASM + 中文字体）
├── scripts/                  # 一键自托管初始化、字体子集构建、SEO 预渲染与发布工具
├── tests/                    # 集成测试、架构契约、Playwright 浏览器/冒烟测试与 DB 回归
└── docs/                     # 架构说明、自托管指南、生产发布手册与专题复盘
```

---

## 本地运行与自托管

### 方式一：直接在线体验（零部署）

直接访问 [GResume 工作台](https://www.506resume.cc/workspace)，选择「从示例开始」或导入现有 PDF / DOCX 简历即可编辑和导出 PDF，无需注册账号。

### 方式二：本机一键初始化运行（推荐开发者与自托管）

**前置环境**：Node.js **24**、pnpm **10.33.3**、Docker（依赖已内置 Supabase CLI 3.4.0，无需全局安装）。开始前请确保本机端口 `5173`、`54321`、`54322` 空闲，且不要将本地 Supabase 栈暴露到公网。

```bash
# 1. 克隆仓库并安装依赖（首次运行请使用独立目录）
git clone https://github.com/506-FETL/resume.git
cd resume
pnpm install --frozen-lockfile

# 2. 一键初始化本地 Supabase、应用全部迁移、上架基础模板并生成 .env.local
pnpm self-host

# 3. 启动本地开发服务器
pnpm dev --host 127.0.0.1
```

打开 <http://127.0.0.1:5173/resume>，点击「创建简历」→「新建空白简历」即可开始编辑与导出。

> [!TIP]
> - **仅开发前端**：可将安装命令替换为 `pnpm --filter granular-resume install --frozen-lockfile`（如需本机预览 Office 文件，则需完整安装）。
> - **已有自管 Supabase 项目**：跳过 `pnpm self-host`，执行 `cp -n .env.example .env.local` 并填入项目地址与 Publishable Key，然后直接运行 `pnpm dev`。
> - **自动化验证本地自托管栈**：安装 Playwright Chromium 后运行 `pnpm build && pnpm self-host:verify`，将自动在隔离浏览器与事务回滚数据库中端到端校验断网编辑、PDF/Word 导出、协作合并与核心数据约束。
> - **停止本地服务**：运行 `pnpm exec supabase stop --workdir .cache/self-host`（切勿对含已有数据的库执行 `db reset`）。

完整生产部署、在空 Supabase 项目上架模板（`pnpm self-host --external`）、Edge Functions 发布与自定义字体托管，请参阅 **[自托管指南](./docs/self-hosting.md)** 和 **[生产发布手册](./docs/production-deployment.md)**。

---

## 环境配置

### 前端公开配置（`.env.local` / Vercel Environment Variables）

所有 `VITE_` 前缀变量都会进入浏览器产物，**只可填写公开配置**。完整示例见 [`.env.example`](./.env.example)。

| 变量名 | 必填 | 默认值 | 说明 |
| :--- | :---: | :--- | :--- |
| `VITE_SUPABASE_URL` | 是 | — | Supabase 项目 API 地址 |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 是 | — | 可公开的 Publishable Key（或 Anon Key） |
| `VITE_BASE_URL` | 否 | `http://127.0.0.1:5173` | 站点基地址，应与 Supabase Auth Site URL 保持一致 |
| `VITE_SELF_HOST` | 否 | `false` | 自托管时设为 `true`，避免请求官方外部素材与星数接口 |
| `VITE_SUPABASE_FUNCTION_REGION` | 否 | `us-east-1` | 数据库密集型 Edge Function 的统一调用区域；可设为 `auto` 或按函数单独覆盖 |
| `SEO_SITE_URL` | 否 | `https://www.506resume.cc/` | 构建期参数：生成预渲染公开页、规范链接与站点地图的根域名 |
| `RESUME_FONT_BASE_URL` | 否 | 同源构建产物 | 构建期可选参数：指向自托管中文字体分片（`.woff2`）的 HTTPS 根地址 |

### 服务端密钥（Supabase Edge Functions Secrets）

模型密钥与签名密钥**严禁写入前端环境变量**，须通过 `supabase secrets set` 注入服务端。本地仅编辑与导出简历不需要配置模型密钥。

| 变量名 | 适用功能 | 说明 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | AI 助手、简历在线识别、JD 解析 | 上游模型 API 密钥（默认对接 DeepSeek） |
| `RESUME_COMMENT_TOKEN_SECRET` | 分享评论与协作鉴权 | 评论访问令牌签名密钥，使用独立的长随机字符串 |
| `RESUME_COMMENT_ANONYMOUS_PEPPER` | 公开分享匿名评论 | 匿名访客身份加盐哈希密钥，需与上一项不同 |
| `MODEL_PROTOCOL` / `MODEL_BASE_URL` | 自定义兼容模型（可选） | 切换其他 OpenAI Chat Completions 兼容服务时设置 `MODEL_PROTOCOL=openai` 与含 `/v1` 前缀的 HTTPS 地址 |
| `MODEL_CHAT` / `MODEL_FAST` / `MODEL_FILES` | 自定义模型映射（可选） | 分别覆盖对话主模型、快速模型与原件读取模型（导入/岗位可再用 `MODEL_IMPORT` / `MODEL_JOB` 细化） |

---

## 隐私与安全设计

- **清晰的本地与云端边界**：未登录时，简历数据仅存于当前浏览器的 IndexedDB（清除浏览器站点数据前请下载 JSON 备份）；免费的简历体检与 JD 关键词匹配完全在本地执行，不上传简历正文。
- **数据库与存储行级隔离（RLS）**：用户简历、历史快照、职业档案、投递原件、AI 会话与岗位数据均在 PostgreSQL 与 Storage 私有桶上启用行级权限控制，按账号严格隔离。
- **服务端分享脱敏与防爆破**：分享密码在服务端加盐哈希校验并实施访问频率限制；当链接隐藏手机号、邮箱或特定模块时，由 Edge Function 在返回前直接裁剪脱敏，不会把隐藏信息下发到浏览器端；修改分享密码后旧访问凭证即时失效。
- **可控透明的 AI 调用**：仅在你主动使用 AI 助手、按岗位改写或勾选在线辅助识别时，相关内容才经服务端 `llm-proxy` 发送给模型。浏览器端不持有模型密钥，也不向客户端暴露上游原件标识；所有 AI 修改建议均需人工确认。
- **输入与预览安全边界**：外部文档导入实施大小与解压体积限制，DOCX/表格原件预览在隔离沙箱与 `DOMPurify` 清洗下渲染。

如发现安全漏洞，请勿在公开 Issue 中披露细节，建议先通过仓库维护入口私下联系或提供最小合成复现信息（切勿附带真实简历、手机号或凭据）。

---

## 路线图

产品迭代围绕「让求职者顺畅完成经历整理 → 岗位定制 → 投递留档 → 面试跟进」分期推进，详细记录见 [产品方向](./docs/specs/2026-10-25-product-roadmap-design.md) 与 [路线图](./docs/plans/2026-10-25-product-roadmap.md)：

- [x] **离线优先与可信起步**：免登录本地编写与 JSON 备份、PDF/DOCX/文本核对导入、零上传本地体检与 JD 匹配
- [x] **确定性 A4 模板与导出**：声明式模板引擎、10 套精选版式、模板版本绑定、中文字体按需分片与布局一致性校验
- [x] **岗位工作流与场景化分享**：按 JD 派生岗位副本、历史 Diff 与恢复、动态审阅（划词评论 + 双 CRDT 实时协作）、固定投递快照与岗位跟进看板
- [ ] **经历素材库深化与 AI 经历访谈**：更系统的长期经历沉淀与结构化事实挖掘
- [ ] **模板决策与进阶交付检查**：按求职场景与经历密度提供更清晰的版式选择与交付核对
- [ ] **面试准备与求职日历**：基于实际投递快照与岗位上下文的面试复盘与日程视图

欢迎在 [GitHub Issues](https://github.com/506-FETL/resume/issues) 提出你的真实使用痛点或功能建议。

---

## 参与贡献

无论是一处文案修正、新模板贡献、缺陷修复还是工程优化，都非常欢迎提交 Pull Request：

1. Fork 本仓库并从 `main` 创建特性分支；
2. 先阅读 [项目架构](./docs/architecture.md) 与 [测试说明](./tests/README.md)，确保遵守模块与页面边界；
3. 提交前运行完整校验门禁，确保格式、类型、单测与生产构建全部通过：

```bash
pnpm check
```

4. 提交信息遵循约定式格式 `type(scope): description`（例如 `fix(editor): 修复长段落跨页断点偏移`）；
5. 发起 [Pull Request](https://github.com/506-FETL/resume/pulls)，写明改动动机与验证步骤，涉及界面变动请附上截图（使用示例数据，避免泄露个人隐私）。

---

## 致谢

GResume 站在众多优秀开源项目的肩膀上，特别感谢以下社区与工具生态：

- [React](https://react.dev/)、[Vite](https://vite.dev/)、[Tailwind CSS](https://tailwindcss.com/)、[Radix UI](https://www.radix-ui.com/)、[shadcn/ui](https://ui.shadcn.com/)、[TanStack Query](https://tanstack.com/query) 与 [Zustand](https://zustand-demo.pmnd.rs/)
- [Supabase](https://supabase.com/) 提供开箱即用的 PostgreSQL、Auth、Storage、Realtime 与 Edge Runtime
- [Tiptap](https://tiptap.dev/)、[Automerge](https://automerge.org/) 与 [Yjs](https://yjs.dev/) 支撑富文本编辑与实时协作体验
- [Noto Sans/Serif SC](https://fonts.google.com/noto)、[IBM Plex Sans SC](https://github.com/IBM/plex)、[霞鹜文楷 (LXGW WenKai)](https://github.com/lxgw/LxgwWenKai) 等开源中文字体作者（完整清单见 [`public/licenses/`](./public/licenses/)）

---

## 许可证

本项目基于 **[MIT License](./LICENSE)** 开源。你可以自由地使用、修改、分发、自托管以及用于商业用途，只需保留原版权与许可声明即可。第三方字体与依赖许可详见 [`public/licenses/`](./public/licenses/)。

---

<div align="center">

由 **[506-FETL](https://github.com/506-FETL)** 维护 · [官网](https://www.506resume.cc/) · [在线工作台](https://www.506resume.cc/workspace) · [版本记录](./CHANGELOG.md) · [问题反馈](https://github.com/506-FETL/resume/issues)

<sub>如果 GResume 帮你顺利整理出满意的简历或拿到了心仪的面试，欢迎点一颗 Star 支持项目继续迭代。</sub>

</div>
