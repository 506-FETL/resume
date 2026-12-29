<h1 align="center">用 GResume 写简历</h1>

<p align="center">开源的简历编辑器和求职跟进工具。按岗位保存投出的简历，面试前随时查阅。</p>

<p align="center">
  <strong><a href="https://www.506resume.cc/workspace">在线写简历</a></strong> ·
  <strong><a href="#本地运行与自托管">自托管</a></strong> ·
  <a href="https://www.506resume.cc/resume-writing">写作指南</a>
</p>

<p align="center">
  <a href="https://www.506resume.cc/workspace"><img src="./docs/assets/readme/hero.svg" alt="从一份基础简历生成岗位副本，分享固定版本，按岗位跟进面试" width="500"></a>
</p>

<p align="center">
  <sub>
    <a href="./README.en.md">English</a> ·
    <strong>简体中文</strong>
  </sub>
</p>

## 快速开始

打开[工作台](https://www.506resume.cc/workspace)，选「从示例开始」，换上自己的项目经历，导出 PDF。无需注册。

## 用 GResume 能做什么

[编辑](#边写边看简历怎么分页) · [检查](#对照职位描述检查简历) · [定制](#为每个岗位定制简历) · [AI](#和-ai-一起改写项目经历) · [分享](#请人审阅再固定投递版本) · [跟进](#记录投递和面试)

### 边写边看简历怎么分页

粘贴旧简历，或导入能提取文字的 PDF、DOCX。试试把双栏换成单栏，预览会显示哪些内容移到了下一页。排好版后，可以导出 PDF 或 Word 兼容文件（`.doc`）。[浏览模板](https://www.506resume.cc/resume-templates) · [查看范例](https://www.506resume.cc/resume-examples)

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/editor-mobile.webp">
    <img src="./docs/assets/readme/screenshots/editor.webp" alt="用卡通贴纸模板预览 Web 前端实习生简历" width="520">
  </picture>
</p>

### 对照职位描述检查简历

岗位要求「自动化测试」，简历里写的是「编写脚本模拟提交空表单，自动核对报错信息」。工具会标出没匹配到的词。回到原句，就能判断是漏写了经历，还是换了种说法。[JD 关键词匹配](https://www.506resume.cc/jd-match) · [检查日期和联系方式](https://www.506resume.cc/resume-checker)

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/jd-match-mobile.webp">
    <img src="./docs/assets/readme/screenshots/jd-match.webp" alt="示例中匹配到 React 和组件库，原句没有直接写出自动化测试" width="520">
  </picture>
</p>

### 为每个岗位定制简历

同一个报名系统，投前端岗时可以写表单交互，投测试岗时可以写怎么复现错误。登录后，选「按岗位改写」，粘贴职位描述，生成独立副本。修改副本不会影响原稿。想找回之前的写法，可以对比和恢复历史版本。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/dashboard-mobile.webp">
    <img src="./docs/assets/readme/screenshots/dashboard.webp" alt="工作台分别列出 Web 前端实习生和前端开发工程师两份本地简历" width="520">
  </picture>
</p>

### 和 AI 一起改写项目经历

「根据同学反馈调整操作流程」具体改了什么？助手追问后，求职者补充说，表单提交失败时，输入框下方会显示提示，页面会跳到第一个填错的位置。登录后，你可以引用简历、岗位和职业档案里的资料，让助手起草修改。你确认后，助手才会写入简历。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/assistant-workspace-mobile.webp">
    <img src="./docs/assets/readme/screenshots/assistant-workspace.webp" alt="求职者与 AI 助手讨论如何描述校园活动报名表的错误提示和自动定位" width="520">
  </picture>
</p>

### 请人审阅，再固定投递版本

登录后，用「请人审阅」让朋友选中原文留评，也可以邀请对方一起编辑。审阅链接可以随云端保存更新。发给招聘方时选「正式投递」，链接就会固定在选定的版本。之后继续改稿，招聘方看到的内容也不会变。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/share-mobile.webp">
    <img src="./docs/assets/readme/screenshots/share.webp" alt="新建正式投递链接，固定当前云端版本，选择是否显示联系方式和允许评论" width="520">
  </picture>
</p>

### 记录投递和面试

- 投出简历后，登录工作台，在「求职跟进」里记录日期和渠道。可以选定发出的简历版本，也可以上传当时提交的文件。导出简历或创建链接不会自动登记投递。
- 面试前，按岗位找回发出的简历。面试后，记下这轮的反馈和下一次面试时间。

## 本地运行与自托管

安装 Node.js 24 和 pnpm 10.33.3，启动 Docker。确保本机端口 `5173`、`54321` 和 `54322` 可用，勿将本地开发服务暴露到公网。项目依赖已包含 Supabase CLI。

**首次安装**请使用独立目录。仓库不提供默认后端。

```bash
git clone https://github.com/506-FETL/resume.git
cd resume
pnpm install --frozen-lockfile
```

只开发前端时，可将安装命令换成 `pnpm --filter granular-resume install --frozen-lockfile`。本机预览 Office 文件需要完整安装，渲染引擎和中文字体由 `server/experience-file-view` 单独维护。

如果已有配置好模板的 Supabase 项目，可跳过 `pnpm self-host`，将 [`.env.example`](./.env.example) 复制为 `.env.local`，填写项目地址和公开密钥，再运行下方的开发命令。

在本机从空库开始时，无需手动创建环境文件。`pnpm self-host` 会启动本机 Supabase、执行数据库迁移并安装两套模板。脚本核实模板可读后会生成 `.env.local`，不会覆盖内容不同的已有配置。

```bash
pnpm self-host
pnpm dev --host 127.0.0.1
```

打开[我的简历](http://127.0.0.1:5173/resume)，依次选择「创建简历」和「新建空白简历」，试用「简约单栏」或「青色标题」。本地编辑、保存和导出无需模型密钥。账号、分享和 AI 服务需要另外配置。

[自托管指南](./docs/self-hosting.md) · [验证断网编辑和导出](./docs/self-hosting.md#核对实际结果) · [部署到自己的 Supabase 项目](./docs/self-hosting.md#在自管的空项目发布基础模板)

## 社区与支持

遇到问题或有功能建议，欢迎在 [GitHub Issues](https://github.com/506-FETL/resume/issues) 反馈。报告问题时请附上复现步骤，用示例数据替换真实简历和联系方式。

[版本记录](CHANGELOG.md) · [正式版本](https://github.com/506-FETL/resume/releases) · [更新日志](https://www.506resume.cc/changelog) · [GResume 官网](https://www.506resume.cc/) · [模板库](https://www.506resume.cc/resume-templates)

<p align="center">
  <a href="https://www.506resume.cc/"><img src="./docs/assets/readme/gresume.png" alt="GResume" width="64"></a>
</p>

## 参与贡献

先读[项目架构](./docs/architecture.md)和[测试说明](./tests/README.md)。运行 `pnpm check` 检查格式和类型、执行单元测试并构建生产包。提交 [Pull Request](https://github.com/506-FETL/resume/pulls) 时请说明改动和验证方法，界面改动请附截图。

[![React、TypeScript、Vite、Tailwind CSS、Tiptap、Zustand 和 Supabase](./docs/assets/readme/tech-badges.svg)](./docs/architecture.md)

<details>
<summary><strong>架构与流程</strong> · 本地编辑、云端同步和岗位版本</summary>

浏览器负责编辑、分页和导出，游客简历保存在 IndexedDB。登录后，Supabase 提供云端同步、历史版本和实时协作。岗位副本与原稿分开保存。

[![浏览器、IndexedDB、Supabase 与模型代理的分工](./docs/assets/readme/architecture.svg)](./docs/assets/readme/architecture.svg)

[![一份简历从创建、岗位改写到固定版本分享与投递跟进的流程](./docs/assets/readme/workflow.svg)](./docs/assets/readme/workflow.svg)

</details>

<details>
<summary><strong>模板与分页</strong> · 模板版本、渲染和 PDF 导出</summary>

正文与模板分开保存。模板发布新版本后，已有简历继续使用原版。预览和 PDF 共用分页规则，打印前还会复核页面布局。

[![选择模板和示例，创建简历并替换经历](./docs/assets/readme/template-journey.svg)](./docs/assets/readme/template-journey.svg)

[![模板更新后，新简历、已有简历和分享快照如何选择版本](./docs/assets/readme/template-release.svg)](./docs/assets/readme/template-release.svg)

[![模板定义、素材与简历正文如何生成预览](./docs/assets/readme/template-architecture.svg)](./docs/assets/readme/template-architecture.svg)

[![测量行高与图片边界，等字体就绪后复核 A4 打印布局](./docs/assets/readme/deterministic-a4-pagination.svg)](./docs/assets/readme/deterministic-a4-pagination.svg)

[模板维护手册](./docs/resume-template-maintenance.md) · [十套模板的 PDF 实测](./docs/resume-pdf-comparison.md)

</details>

<details>
<summary><strong>AI、分享与协作</strong> · 写入确认、固定版本和评论定位</summary>

助手写入前会校验字段并展示差异。多人编辑时，Automerge 合并表单字段，Yjs 合并富文本。评论保留选中的原文和前后文，方便改稿后重新定位。

[![助手调用工具、确认修改与结算额度](./docs/assets/readme/agent-control-plane.svg)](./docs/assets/readme/agent-control-plane.svg)

[![从选定岗位、确认修改到发布固定版本的请求顺序](./docs/assets/readme/product-sequence.svg)](./docs/assets/readme/product-sequence.svg)

[![Automerge 和 Yjs 如何合并并同步多人修改](./docs/assets/readme/dual-crdt-collaboration.svg)](./docs/assets/readme/dual-crdt-collaboration.svg)

[![按版本保存评论，重新定位原文并补齐断线期间的评论](./docs/assets/readme/comment-anchoring-recovery.svg)](./docs/assets/readme/comment-anchoring-recovery.svg)

</details>

## 数据与隐私

未登录时，简历只保存在当前浏览器。清除站点数据前，请在「我的简历」里下载 JSON 备份，或登录后同步到云端。恢复备份时选「导入旧简历」。免费的简历检查和 JD 关键词匹配都在浏览器里运行。

使用 AI 助手、按岗位改写或勾选「使用在线辅助识别」时，相关内容会发送给模型。部分操作会消耗 AI 额度。

## 许可证

[MIT](./LICENSE) © [506-FETL](https://github.com/506-FETL) · [第三方许可](./public/licenses/)
