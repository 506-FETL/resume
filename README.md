<p align="center">
  <a href="https://www.506resume.cc/">
    <img src="./docs/assets/readme/gresume.png" width="96" alt="GResume" />
  </a>
</p>

<h1 align="center">GResume</h1>

<p align="center">开源的在线简历编辑器和求职工作台</p>

<p align="center">
  <a href="https://www.506resume.cc/workspace"><strong>写简历</strong></a> ·
  <a href="https://www.506resume.cc/resume-templates">模板</a> ·
  <a href="https://www.506resume.cc/resume-examples">范例</a> ·
  <a href="#架构与流程">架构图</a> ·
  <a href="#本地运行与自托管">本地运行</a>
</p>

[![GResume 总览，从本地编写基础简历到按岗位定制、分享固定版本和跟进面试](./docs/assets/readme/hero.svg)](./docs/assets/readme/hero.svg)

## 编辑与导出

**无需注册即可编辑简历并导出 PDF 或 Word。** 你可以粘贴旧简历，导入可提取文字的 PDF 或 DOCX，也可以从空白模板开始写。修改内容、切换模板时，预览会实时更新排版和分页。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/editor-mobile.webp" />
    <img src="./docs/assets/readme/screenshots/editor.webp" alt="GResume 编辑器中使用卡通贴纸模板的前端实习简历" />
  </picture>
</p>

要试用图中的版式，首次打开[工作台](https://www.506resume.cc/workspace)时选「从示例开始」，再选「应届生」和「卡通贴纸」模板。

投递前，用[简历检查](https://www.506resume.cc/resume-checker)核对联系方式、日期和未替换的示例文字，或用 [JD 关键词匹配](https://www.506resume.cc/jd-match)查看职位描述里的关键词出现在简历的哪些段落。两项工具都免费，文字只在浏览器里处理。

## 管理多份简历

在工作台里，你可以分别打开不同岗位的简历，继续编辑或检查后导出。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/dashboard-mobile.webp" />
    <img src="./docs/assets/readme/screenshots/dashboard.webp" alt="工作台中的两份本地简历，分别用于申请前端实习和前端开发岗位" />
  </picture>
</p>

未登录时，简历只保存在当前浏览器。清除站点数据前，请在「我的简历」里下载 JSON 备份，或登录后同步到云端。要恢复备份，在「导入旧简历」中选择 JSON 文件即可。

## 岗位定制与投递跟进

登录后，你可以用同一份简历申请多个岗位，为每个岗位保留独立的版本和面试记录。

[![正式投递示例，从基础简历生成岗位副本，分享固定版本，再跟进面试](./docs/assets/readme/workflow.svg)](./docs/assets/readme/workflow.svg)

- **按岗位改写**　选一份简历，粘贴职位描述，生成独立副本。修改副本不会影响原稿。
- **简历优化**　对照原文逐条查看修改建议，跟踪哪些问题已经解决。需要找回之前的写法时，可以对比和恢复历史版本。
- **审阅与协作**　请朋友选中原文留下评论，或邀请对方一起编辑。审阅链接可以随云端保存自动更新，也可以固定版本。正式投递链接始终展示固定版本。
- **求职跟进**　投递后，记录日期和渠道，按需附上简历版本或上传原件。面试前可以按岗位找回发出的简历，查看每轮反馈和下一次面试安排。

## AI 助手

登录后，你可以在对话中引用简历、目标岗位和「职业档案」里的项目资料。助手修改简历前会展示改动，等你确认后再写入。

比如，上面的实习简历只写了「根据同学试用反馈调整操作流程」。在这段示例对话里，求职者补充了具体做法，助手据此写出了表单如何提示错误、如何定位到填错的输入框。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/assistant-workspace-mobile.webp" />
    <img src="./docs/assets/readme/screenshots/assistant-workspace.webp" alt="AI 助手示例对话，围绕校园活动报名系统的表单校验改写项目经历" />
  </picture>
</p>

使用 AI 助手、按岗位改写或勾选「使用在线辅助识别」时，相关内容会发送给模型。部分操作会消耗 AI 额度。

## 架构与流程

浏览器负责编辑、排版和导出，本地简历保存在 IndexedDB。公开模板可以匿名读取。登录后，Supabase 提供云端同步、版本管理和实时协作，模型请求由服务端代理转发。

[![系统架构，浏览器工作台、本地文档、Supabase 服务与模型代理](./docs/assets/readme/architecture.svg)](./docs/assets/readme/architecture.svg)

### 模板与分页

正文和模板分开保存。换模板时，编辑器用同一份经历重新排版。模板发布新版本后，已有简历继续使用原来的版本。预览和 PDF 共用分页规则，打印前还会复核页面布局。

|                                                                 用模板创建简历                                                                  |                                                                            模板版本管理                                                                             |
| :---------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
|        [![挑选排版、预览示例、创建简历并替换经历](./docs/assets/readme/template-journey.svg)](./docs/assets/readme/template-journey.svg)        |       [![新模板发布后，已有简历、新简历和固定版本分享分别读取哪些资源](./docs/assets/readme/template-release.svg)](./docs/assets/readme/template-release.svg)       |
|                                                                  **模板渲染**                                                                   |                                                                          **A4 分页与打印**                                                                          |
| [![模板定义、示例、素材与用户正文如何生成预览](./docs/assets/readme/template-architecture.svg)](./docs/assets/readme/template-architecture.svg) | [![按实际行高与图片边界分页，等字体就绪后复核打印布局](./docs/assets/readme/deterministic-a4-pagination.svg)](./docs/assets/readme/deterministic-a4-pagination.svg) |

[模板维护手册](./docs/resume-template-maintenance.md) · [十套模板的 PDF 实测](./docs/resume-pdf-comparison.md)

### AI、分享与协作

以正式投递为例，助手先校验字段并展示差异。你确认修改后，可以选择这版简历，创建固定版本的分享链接。

多人编辑时，Automerge 合并表单字段，Yjs 合并富文本。评论会保留选中的原文和前后文，方便改稿后重新定位。

|                                                                          AI 写入确认                                                                           |                                                                            固定版本分享                                                                             |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
|               [![模型调用工具、确认写入并结算额度](./docs/assets/readme/agent-control-plane.svg)](./docs/assets/readme/agent-control-plane.svg)                |             [![求职者、浏览器、云端服务和模型代理之间的请求顺序](./docs/assets/readme/product-sequence.svg)](./docs/assets/readme/product-sequence.svg)             |
|                                                                        **多人实时协作**                                                                        |                                                                         **评论定位与恢复**                                                                          |
| [![Automerge 和 Yjs 如何合并修改、同步光标并避免重复广播](./docs/assets/readme/dual-crdt-collaboration.svg)](./docs/assets/readme/dual-crdt-collaboration.svg) | [![按版本保存评论，重新定位原文并补齐断线期间的评论事件](./docs/assets/readme/comment-anchoring-recovery.svg)](./docs/assets/readme/comment-anchoring-recovery.svg) |

## 本地运行与自托管

准备 Node.js 24、pnpm 10.33.3、Docker 和 Supabase CLI。在独立目录中运行以下命令。

```bash
git clone https://github.com/506-FETL/resume.git
cd resume
pnpm install --frozen-lockfile
pnpm self-host
pnpm dev --host 127.0.0.1
```

打开[我的简历](http://127.0.0.1:5173/resume)，选择“新建空白简历”，使用“简约单栏”或“青色标题”。游客可以在浏览器中编辑、保存和导出 PDF，无需模型密钥。

`pnpm self-host` 会启动本机 Supabase，执行数据库迁移，发布两套 v3 模板并生成 `.env.local`。首次安装需要下载依赖和镜像。仓库不提供默认后端。使用上述命令时，无需手动创建环境文件。已有自管项目时，可以跳过初始化，将 [`.env.example`](./.env.example) 复制为 `.env.local`，填写自己的 Supabase 地址和公开密钥。

连接自己的空项目、运行断网验收或启用账号、分享与 AI，请看[自托管指南](./docs/self-hosting.md)。

## 参与贡献

[![技术栈包括 React、TypeScript、Vite、Tailwind CSS、Tiptap、Zustand 和 Supabase](./docs/assets/readme/tech-badges.svg)](./docs/assets/readme/tech-badges.svg)

- [报告问题](https://github.com/506-FETL/resume/issues)时，请附上复现步骤，用示例数据替换真实简历和联系方式。近期变更见[更新日志](https://www.506resume.cc/changelog)。
- 开发前可查阅[项目架构](./docs/architecture.md)和[测试说明](./tests/README.md)。运行 `pnpm check` 检查格式和类型、执行单元测试并构建生产包。
- 提交 [Pull Request](https://github.com/506-FETL/resume/pulls) 时，请说明改动和验证方式。界面改动请附截图。

## 许可证

[MIT](./LICENSE) © [506-FETL](https://github.com/506-FETL) · [第三方许可](./public/licenses/)
