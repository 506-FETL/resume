# 自托管指南

## 在本机从空库开始

按 [README](../README.md#本地运行与自托管) 安装。验证用的是 Node.js 24、pnpm 10.33.3、Docker 和 项目依赖中固定的 Supabase CLI 3.4.0。通过 `pnpm exec supabase` 使用同一版本。先确认 5173、54321 和 54322 端口可用，清除终端中覆盖本地文件的 `VITE_SUPABASE_*` 变量。Supabase 本地开发栈只用于受信任的本机环境，勿将其端口暴露到公网。

`pnpm self-host` 使用 `.cache/self-host` 下的独立 CLI 项目，运行迁移，向 Storage 发布预览图，再在同一数据库事务中发布定义与目录。两套模板绑定随迁移安装的示例，保留旧版本。脚本会按哈希核对图片，并使用公开密钥回读上架记录、示例和定义。只有回读通过才写入 `.env.local`。请勿提前复制示例文件，已有 `.env.local` 与目标配置不同时脚本会停止。网络中断后可直接重试，不需要清库。已上传的同内容图片会复用，已修改的目录或同版本的不同定义不会被覆盖。

最小安装只需要 Auth、REST、数据库和存储等本地服务。游客简历保存在当前浏览器的 IndexedDB 中，切换域名或清除站点数据前请先备份。本机未启动邮件与 Edge 运行时。在线分享、多人会话、投递原件和 AI 需要按下文配置相关服务。

### 核对实际结果

在已初始化的本机目录中运行以下命令。需要中文字体、Chromium 和空闲的 4291、4293 端口。

```bash
pnpm exec playwright install chromium
pnpm build
pnpm self-host:verify
```

第一部分拦截非本机 HTTP 请求，在独立浏览器上下文中分别新建简历，添加工作经历，断网改名并等到本地保存，恢复网络后刷新。脚本通过“导出 Word”下载两份 Word 兼容的 HTML 文件（扩展名为 `.doc`），核对文件名和正文中的姓名、公司、职位。再从“导出 PDF”捕获打印文档，通过 Chromium 的打印接口分别开启和关闭背景，检查页数和同样三项内容。两份 Word 文件与四份 PDF 位于 `tests/.cache/self-host/`。

第二部分仅连接上面启动的本机数据库，在最后回滚的事务内使用合成数据。它调用文本导入、两份 Automerge 副本、助手栏目校验和数据库函数，检查过期写入、历史版本重放、岗位副本、分享和重复投递。两个独立的 Chromium 会话使用编辑器的表单同步代码，一端离线修改，另一端重排，再次打开后交叉删除与编辑。测试控制文档交换时机并固定模型输出。公网模型、邮件和两台设备之间的 Realtime 传输需要单独验证。

独立的[自托管验收工作流](../.github/workflows/self-host.yml)在相关 PR 和每周六 19:35 UTC 运行，也可手动触发。它从空库连续初始化两次，再构建并执行上述验收，不使用生产凭证。

停止本机服务用 `supabase stop --workdir .cache/self-host`。再次运行 `pnpm self-host` 即可重启。不要使用 `db reset` 处理已有数据。

### 在自管的空项目发布基础模板

先按下文“链接项目并应用迁移”完成数据库安装。仅在自己的新项目上操作，核对 API 与数据库指向同一实例。使用单次终端会话或 CI 的秘密变量提供下表参数，执行 `pnpm self-host --external`。这一模式不执行迁移，也不启动 Docker。完成后撤销临时凭据。

| 变量                    | 用途                                             |
| ----------------------- | ------------------------------------------------ |
| `SELF_HOST_API_URL`     | Supabase API 根地址                              |
| `SELF_HOST_SITE_URL`    | 前端站点根地址                                   |
| `SELF_HOST_DB_URL`      | 可发布模板的 PostgreSQL 连接串，远端启用证书校验 |
| `SELF_HOST_PUBLIC_KEY`  | publishable 或 anon key                          |
| `SELF_HOST_SERVICE_KEY` | 仅上传 Storage 预览图的服务端 service role key   |

配置生成后再运行 `pnpm build`。默认关闭索引和工作台服务端加速。上线前按需更改 SEO 和认证回调。要发布自己的版式，按[模板维护手册](resume-template-maintenance.md)新建版本。

## 前端配置与构建

`pnpm self-host` 已自动生成本机配置。若自行管理 Supabase 且没有运行初始化脚本，在项目根目录执行 `cp -n .env.example .env.local`，把占位符换成自己的配置，再启动开发服务。旧检出目录可能还留有 `.env`，请先核对目标地址和终端环境变量。不要将本地配置提交到 Git。

部署到 Vercel 时，在项目的 Environment Variables 中为 Production 配置下表的必需项并重新构建。Preview 需要单独配置隔离项目。

| 变量                                   | 说明                                                                  |
| -------------------------------------- | --------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`                    | 必需，Supabase 项目 URL                                               |
| `VITE_SUPABASE_PUBLISHABLE_KEY`        | 必需，可公开的 publishable / anon key                                 |
| `VITE_BASE_URL`                        | 站点基地址，保持与 Supabase Auth 的 Site URL 一致                     |
| `VITE_SELF_HOST`                       | 自托管设为 `true`，避免加载官方站点的外部素材                         |
| `VITE_SUPABASE_FUNCTION_REGION`        | 可选，数据库密集函数的统一区域；默认 `us-east-1`，`auto` 使用自动选择 |
| `VITE_RESUME_COMMENTS_FUNCTION_REGION` | 可选，覆盖评论及实时协作函数区域                                      |
| `VITE_JOB_SUBMISSIONS_FUNCTION_REGION` | 可选，覆盖投递记录及原件函数区域                                      |
| `VITE_RESUME_SHARE_FUNCTION_REGION`    | 可选，覆盖分享读取与管理写入函数区域                                  |

`VITE_` 变量会写入浏览器构建产物，只能放公开配置。模型密钥、service role key 和评论签名密钥放在服务端。

分享、评论/实时协作和投递函数需要多次访问数据库或存储，跨区会累积网络等待。单函数配置优先于统一配置，单函数也可设为 `auto`。默认区域对应当前站点的数据库；自托管请按 Supabase 项目的实际区域设置统一配置。模型代理、JD 识别和简历智能导入仍使用自动地区策略，不能只按数据库位置判断整条模型链路。SDK 指定地区会发送 `x-region`，函数 CORS 预检须允许该请求头；鉴权仍使用 Authorization。区域选择方式见 [Supabase 官方说明](https://supabase.com/docs/guides/functions/regional-invocation)。

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

生产资源位于 `dist/`。使用 `pnpm build` 才会生成预渲染首页、六页静态指南、十套模板详情、两个公开工具、应用入口和站点地图。自托管时将 `SEO_SITE_URL` 设为对外的站点根网址，例如 `https://resume.example.com/`。默认值为 `https://www.506resume.cc/`，与认证回调地址分开配置。Vercel Preview 自动为首页、指南和工具添加 `noindex`，其他测试环境可设置 `SEO_NOINDEX=true`。修改后重新构建。

静态托管请参照 [`vercel.json`](../vercel.json)。根路径提供 `index.html`。指南使用无后缀网址，例如 `/resume-examples` 读取 `resume-examples.html`，`/resume-examples/product-designer` 读取 `resume-examples/product-designer.html`。同时存在同名目录时优先匹配 HTML 文件。对带扩展名或末尾斜杠的页面地址做永久跳转，保留查询参数。列出的工作台、账号和分享路径提供 `app.html`，保留查询参数。API 和静态文件独立处理，未知路径返回 `404.html` 和 HTTP 404。不要把所有请求重写到首页。部署后检查 `/robots.txt`、`/sitemap.xml`、工作台深链接和随机无效地址。

经历资料中的 Office 指定页、工作表预览和问答使用同源的 `POST /api/experience-file-view`。Vercel 构建 `api/` 函数时会读取与前端相同的生产配置，随函数保存 Supabase 项目 URL、公开密钥和函数区域。在 Vercel 单独设置的同名运行时变量优先。通过其他平台部署该函数时，先运行 `pnpm run vercel-build`，将生成的 `build/experience-file-view-config.json`、LibreOffice WASM 和中文字体与函数一起打包。该路径须优先于静态路由回退。本地 `pnpm dev` 和 `pnpm preview` 均已接入该接口。

构建沿用 Vite 7 默认浏览器基线、自动分包和 Terser，保留 WASM 插件。公开分享与普通外壳不提前加载编辑工具栏；不要重新合并成包含编辑器的全站 vendor 包。Vercel 配置仅对带内容哈希的 `/assets/` 设置一年 immutable，HTML 与其他 public 文件继续 no-cache。部署到其他静态服务器时也需分别设置这两类规则；不要长期缓存分享接口返回的正文。

### pnpm 安装时反复提示文件描述符警告

在 Apple 芯片的 Mac 上，曾遇到本地编译的 Node.js 24.16.0 在工作线程中误报 `File descriptor … opened in unmanaged mode twice` 和 `closed but not opened in unmanaged mode`。同一工作线程连续开关文件 100 次，旧构建报了 199 次警告；换用同版本的官方 macOS arm64 二进制后，警告消失。

遇到同样现象时，用 `node -p 'process.execPath'` 确认终端实际使用的 Node，再修复该运行时。用 nvm 新装某个版本时可用 `nvm install -b <版本号>` 只安装预编译包。修复后，在另一个使用该 Node 的目录运行 `pnpm install`，确认安装成功且没有上述警告。

## 搜索验证与监控

运行 `pnpm seo:report` 保存正式站巡检结果。Google 只读 API、本地 CSV、各平台提交和复查步骤见[搜索监测手册](search-monitor.md)。

如需用 HTML 标签验证网站所有权，构建时可设置 `SEO_GOOGLE_VERIFICATION`、`SEO_BING_VERIFICATION` 和 `SEO_BAIDU_VERIFICATION`。只填写平台给出的公开 meta 标签的 content 值。不要填整段 HTML、账号密码、API 密钥或 OAuth 令牌。构建只在允许收录的首页输出对应标签，预览站不输出。已用 DNS 验证时无需添加标签。平台入口见 [Google](https://support.google.com/webmasters/answer/9008080?hl=zh-Hans)、[Bing](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b) 和[百度](https://ziyuan.baidu.com/college/courseinfo?id=267&page=1)。

- 运行 `pnpm build` 后，用 `pnpm seo:check --local` 检查本地生产包。CI 每次构建都执行这一步。生产浏览器测试额外拦住脚本，核对接管前后导航、文件夹和首屏 CLS。
- 发布后在相同配置和版本下运行 `pnpm seo:check`。命令会读取本地构建地图，并逐页请求正式域名，检查状态码、抓取规则、地图、索引指令、标题、摘要、规范网址、主标题、公开工具脚本和已配置的验证标签。只读检查不向平台提交数据。
- “正式站搜索巡检”工作流可在 main 分支手动运行。需要定时检查时，发布后在 GitHub Actions 仓库变量中设置 `SEO_MONITOR_ENABLED=true`。默认关闭。巡检用 `pnpm seo:check --from-source` 从主分支公开页生成网址清单，省去整站构建。常规 CI 会逐项对照清单与生产包站点地图。自托管时配置与正式站一致的 `SEO_SITE_URL` 及需要核对的验证值。若主分支比正式站先新增或撤下页面，检查会报告版本差异。
- 在站长平台完成所有权验证后，再提交正式站的 `/sitemap.xml`。按页面和搜索词查看收录、曝光、点击和点击率。HTTP 检查无法确认实际收录或排名。

### 刷新公开模板图片

日常构建直接使用 `public/guides/previews/` 中的 WebP。更换精选模板时先复核 `src/guides/featured.ts` 的名称、版本、默认示例和关联模板。使用 Node 24，运行 `pnpm exec playwright install chromium` 安装 Chromium，确保系统已安装中文字体，配置公开的 Supabase 地址及发布密钥，运行 `pnpm seo:images`。脚本只读取已上架官方目录和对应公开示例图片。示例版本发生变化时先人工核对素材和授权，再调整脚本的版本校验。不要使用用户简历。

逐张检查缩略图、完整预览和横版分享图，确认中文字体和示例信息无误。下架时同步移除公开入口、关联链接与对应三张图。运行 `pnpm build` 和 `pnpm seo:check --local`，确认每个详情页在图片地图中对应完整预览。图片使用原生元素并保留尺寸，参考 [Google 图片搜索指南](https://developers.google.com/search/docs/appearance/google-images)和[图片站点地图](https://developers.google.com/search/docs/crawling-indexing/sitemaps/image-sitemaps)。

### 公开简历工具

`/resume-checker` 和 `/jd-match` 使用独立的工具脚本。部署时同时提供无后缀页面、`/guides/tools.css` 和构建产物中对应的 `/assets/public-tools-*.js`。保留这些页面仅在浏览器处理简历的约定，避免接入采集表单内容的分析脚本或会话回放。

完成构建后，运行 `pnpm test:smoke` 验证禁用脚本时的示例、首次加载后的断网检查和离页清空。公开检查只做文字核对。需要保存报告或使用模型时，用户自行进入工作台，粘贴内容不会随链接带过去。

## 数据库与核心函数

准备 Supabase CLI 和目标项目。仓库已包含 [`supabase/config.toml`](../supabase/config.toml) 与[迁移](../supabase/migrations/)，无需重新初始化。CLI 用法参见官方[环境管理](https://supabase.com/docs/guides/deployment/managing-environments)和[函数部署](https://supabase.com/docs/guides/functions/deploy)文档。

工作台在 Vercel 构建时默认只合并过期会话的续期和首次读取。其他环境部署了工作台服务端入口后，可显式配置 `WORKSPACE_START=refresh`。原来的 `WORKSPACE_START=1` 已退出，有效会话直接读取数据。

### 1. 链接项目并应用迁移

```bash
supabase login
supabase link --project-ref <project-ref>
supabase db push --dry-run
supabase db push
supabase migration list
```

先确认项目和 dry-run 列表，再执行正式迁移。已有数据库还需核对远端迁移记录。

升级已有实例时，先应用数据库迁移并核对账本，再部署本次改动涉及的 Edge 函数，最后发布前端。资料同步触发器随数据库迁移安装，客户端改名或上传头像时无需额外查询部署状态。涉及上传预约和投递来源时，数据库与函数应在同一发布窗口切换，等待旧请求结束再恢复相关写入。若版本未对齐，先完成升级，不要让客户端自动改用旧写入方式。

此前的[精简迁移](archive/superpowers/2026-Q4/plans/2026-12-23-simplification.md)还会收回未带回执的历史写入权限，移除工作台七参数统计和评论旧签名。已有站点先确认旧调用方退出，或在维护窗口停止相关流量并等待已发出的请求结束。先备好新配置和发布包，再按顺序更新数据库、函数和前端，核对后恢复流量。不要根据停用状态猜测旧分享是否要设密。

升级到[私有协作收件箱和单次发布](archive/superpowers/2026-Q4/plans/2026-12-29-review-closure.md)时，先安排维护窗口，让协作者保存并退出。旧客户端若仍在公开频道广播，数据库迁移无法关闭已打开的浏览器连接。切换完毕后让所有端刷新，重新开启协作。旧版 ATS 补记入口保留到历史待办全部核实。

### 2. 设置服务端密钥

将以下配置写入已被 Git 忽略的 `supabase/functions/.env`，每个评论密钥使用不同的长随机值：

```dotenv
# 启用模型服务时填写，默认使用 DeepSeek
OPENAI_API_KEY=your-server-api-key
RESUME_COMMENT_TOKEN_SECRET=replace-with-a-long-random-secret
RESUME_COMMENT_COLLABORATOR_SECRET=replace-with-a-different-random-secret
RESUME_COMMENT_ANONYMOUS_PEPPER=replace-with-a-different-random-secret
RESUME_COMMENT_REALTIME_SECRET=replace-with-a-different-random-secret
```

```bash
supabase secrets set --env-file supabase/functions/.env
supabase secrets list
```

托管 Edge Functions 自动注入 `SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY`。密钥管理参见 [Supabase 官方文档](https://supabase.com/docs/guides/functions/secrets)。不要提交真实环境文件或将密钥放入截图。

### 3. 部署核心函数

```bash
supabase functions deploy resume-share
supabase functions deploy resume-comments
supabase functions deploy llm-proxy
supabase functions deploy resume-import
supabase functions deploy job-profile
supabase functions deploy job-submissions
supabase functions deploy experience-sources
```

用 `supabase functions list` 核对七个业务函数。模型代理、简历导入和职位描述解析统一读取 `OPENAI_API_KEY`。默认使用 DeepSeek。若使用其他兼容 Chat Completions 的服务，同时设置 `MODEL_PROTOCOL=openai`、`MODEL_BASE_URL`（含所需的 /v1 前缀，不含 /chat/completions）、`MODEL_CHAT` 和 `MODEL_FAST`。简历导入和岗位解析可分别用 `MODEL_IMPORT` 和 `MODEL_JOB` 覆盖快速模型。远端只接受 HTTPS。本地容器访问宿主机可用 http://host.docker.internal。兼容模式只发送通用参数，不支持原件上传。默认协议下 `MODEL_FILES` 可单独指定原件模型。供应商需支持实际使用的工具、结构化输出、流式用量和上下文预算。先用合成材料验证再开放账号。线上导入日限额可用 `RESUME_IMPORT_USER_DAILY_LIMIT`、`RESUME_IMPORT_GLOBAL_DAILY_LIMIT` 调整。本机读取不依赖在线识别。

### 4. 配置认证回调并验收

在 Supabase Dashboard 的 **Authentication → URL Configuration** 中设置生产 Site URL，并将实际使用的完整路径加入 Redirect URLs：

- `<站点地址>/resume/editor`：编辑器认证回调。
- `<站点地址>/reset-password`：邮件找回密码。
- 本地调试时，按实际端口添加对应 `http://localhost:5173/...` 地址。

不要使用允许任意来源的通配符。密码恢复页要求有效恢复会话；PKCE 回调还需要发起流程的浏览器保有 verifier。普通登录状态不能直接通过恢复页改密码。

部署后用普通用户验证登录、密码恢复、简历保存、分享访问、评论与 AI 请求。再用测试材料分别完成勾选在线辅助识别后导入简历、解析职位描述、保存并重新打开投递材料、在职业档案中上传和读取资料，并检查跨用户数据隔离。仅函数返回 200 或未登录请求被拒绝，不足以确认完整业务可用。

### 投递附件的后台清理

删除岗位时，数据库在同一事务里登记待清理的投递附件。每五分钟，`resume-submission-cleanup` 最多选取十个有积压的账户，调用 `job-submissions/cleanup`。每批清理前，数据库会排除仍被投递或修订记录引用的文件，确认原件已从 Storage 消失后才移除登记。用户退出登录或关闭页面也能继续清理。

这项任务需要下方的维护令牌和项目 URL，使用已部署的 `job-submissions`，无需打开告警或临时数据清理开关。投递清理允许管理员在 Vault 中设置自托管 HTTPS 域名及可选端口，例如 `https://api.example.org:8443`。该地址必须是可信的项目根地址，不能包含账号、密码、路径、查询或片段。任务会将维护令牌发送到该地址。未配置凭据时，待清理附件会留在私有存储中。排查积压可用数据库管理账号执行 `select count(*) from private.deleted_submission_files`。令牌轮换后，更新已有的同名 Vault secret 和 Edge secret。

调度时单个账户入队失败不会中断其余账户。HTTP 失败、超时和响应丢失由既有的每分钟核对任务记录。管理员可按以下方式检查最近结果。配置不完整时会记录 `submission_config_invalid`，入队异常记录 `submission_enqueue_failed`，均不会移除文件登记。

```sql
select started_at, outcome, error_code
from private.backend_maintenance_runs
where job_name = 'submission_cleanup'
order by started_at desc
limit 20;
```

## 可选运维任务

GitHub stars 缓存和后端监控不影响核心编辑流程，需要时再部署：

```bash
supabase functions deploy github-stars-refresh
supabase functions deploy backend-ops-monitor
```

| Secret                      | 用途                          |
| --------------------------- | ----------------------------- |
| `BACKEND_MAINTENANCE_TOKEN` | 后端维护调用鉴权，至少 32 位  |
| `GITHUB_TOKEN`              | GitHub stars 缓存刷新         |
| `OPS_ALERT_WEBHOOK_URL`     | 后端运维告警                  |
| `BACKEND_DB_METRICS`        | 只需要数据库指标时设为 `true` |

通常从平台日志检查请求和错误。配置了 `OPS_ALERT_WEBHOOK_URL` 的项目会继续汇总数据库指标，已有记录会保留。单独配置维护令牌不会让业务请求写入监控表。

先将同一个维护令牌配置为 Edge secret 和 Vault secret，再设置项目 URL。

```bash
supabase secrets set BACKEND_MAINTENANCE_TOKEN=replace-with-the-same-long-random-token
```

```sql
select vault.create_secret(
  'https://your-project-ref.supabase.co',
  'resume_backend_project_url'
);
select vault.create_secret(
  'replace-with-the-same-long-random-token',
  'resume_backend_maintenance_token'
);
```

`cleanup_enabled` 与 `edge_jobs_enabled` 默认均为 `false`。需要同时启用临时数据清理和 Edge 运维任务时，再执行 `select private.set_backend_maintenance_flags_v1(true, true)`。

仅需要显示并定时更新 GitHub Stars 时，在部署 `github-stars-refresh` 并配置上述维护令牌和 Vault 后，单独启用刷新即可，无需开启监控或清理任务：

```sql
update private.backend_maintenance_config
set github_stars_refresh_enabled = true, updated_at = now()
where singleton;
select private.invoke_backend_edge_job_v1('github-stars-refresh');
```

`github_stars_refresh_enabled` 默认也是 `false`。启用后沿用每 6 小时一次的刷新计划；首次刷新成功前，前端不会显示 Star 数量。原有 `edge_jobs_enabled` 开关仍可同时启用全部 Edge 运维任务。

## 开发验证

Node.js 24 下执行 `pnpm check` 校验格式、类型、Vitest 和生产构建。开发时用 `pnpm test:watch`，单独检查 Vitest 覆盖率用 `pnpm test:coverage`。安装 Chromium 后执行 `pnpm test:coverage:frontend` 验证前端全量行覆盖率，单跑浏览器回归用 `pnpm test:e2e`。隔离服务、浏览器和 PostgreSQL 测试步骤见[测试说明](../tests/README.md)。

数据库合约位于 [`supabase/tests/database`](../supabase/tests/database/)。在已安装 Supabase CLI 和容器运行环境的本机执行：

```bash
supabase start
supabase db reset --local
supabase test db --local
```

`db reset --local` 会重建本地数据库。迁移与 Edge Function 修改还需完成对应的权限、并发和业务流程验证。

## 字体与离线部署

默认构建从锁定的依赖生成中文字体分片，与网页同源提供，不访问官方素材桶。开发服务器直接使用依赖自带的字体。首次构建或锁文件变化后需重新切片，可在构建前执行 `node scripts/fonts/build.mjs` 预热缓存。缓存位于 `node_modules/.cache/resume-fonts/`，部署时保留整个 `dist/assets/`。

使用 Supabase 托管字体时，先[应用迁移](#1-链接项目并应用迁移)。迁移会创建公开桶 `resume-fonts`，只接受 `font/woff2`，每个文件不超过 1 MiB。已有同名桶的配置会保留，上传前请核对公开读取和文件限制。迁移不会上传字体。

只有在自己的 HTTPS 主机已提供相同版本的全部分片时，才在构建进程设置 `RESUME_FONT_BASE_URL`。其下按 `<版本哈希>/<字体名>-<内容哈希>.woff2` 提供文件，允许跨域读取并返回 `font/woff2`。构建不会上传文件。详见[模板维护手册](resume-template-maintenance.md#中文字体分片)。
