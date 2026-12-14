# 本地回归

## 各类测试能验证什么

| 入口              | 覆盖范围                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`       | Vitest 同时收集 `src/**/__SPEC__/` 的模块测试和 `tests/unit/` 的跨模块、工程与文档约定。                                        |
| `pnpm test:e2e`   | Playwright 在 Chromium 中运行应用页面流程和浏览器集成测试。两者共用开发服务，网络请求只放行本地站点，其余请求由测试应答或拦截。 |
| `pnpm test:smoke` | 运行构建产物，检查四个真实路由的首屏内容、页面异常和脚本数量。                                                                  |
| `pnpm test:db`    | 在一次性 PostgreSQL 测试库里运行迁移和事务断言，验证真实数据库行为。                                                            |

### 为什么浏览器测试里有 HTML 和 TSX

- `routes`、`journeys`、`editor`、`drafts` 和 `*-flow` 从应用路由操作真实页面。编辑器用真实 IndexedDB 保存。手机 PDF 用例从编辑器进入预览，在 `print()` 返回后读取打印副本，检查返回编辑时的清理和再次导出的内容。真机验收还要查看系统打印预览，保存后重新打开 PDF，核对首尾页和中文正文。
- `assistant.html` 和 `assistant.tsx` 单独挂载确认卡和画布记录。`assistant`、`cloud`、`create`、`history` 用例通过这个入口调用正式工具、编辑器和保存逻辑，模拟写入失败、冲突或回执丢失。历史版本页面用例也借它准备初始快照。这里没有调用真实模型或线上数据库。
- `options.html` 和 `options.tsx` 把分享和求职跟进的候选组件放在同一页，验证共享请求、失效和重试。两个正式弹层会限制外部交互，不能同时操作。

助手页的账户读取是异步的。首次打开用 `openAssistant`，已配置网络的独立入口和刷新后用 `waitForAssistant`。浏览器可将元素 ID 暴露为同名的窗口属性，挂载节点与测试接口须分别命名。等待实际方法可调用后再操作，避免把 DOM 元素当成测试接口。

## 运行方式

- Node.js 24、仓库指定的 pnpm 和 `pnpm install --frozen-lockfile`。`pnpm test` 用 Vitest 跑领域函数、状态、组件、架构及文档合约。`pnpm test:coverage` 使用 V8，HTML 报告在 coverage 目录。`pnpm check` 还包含格式、类型和生产构建。
- `pnpm exec playwright install chromium` 后运行 `pnpm test:e2e`，由 Playwright 在 4176 启动专用服务。浏览器只访问本地测试站点。编辑器使用真实 IndexedDB，云端访问使用隔离数据和可控的延迟、错误及回执。运行 `pnpm build && pnpm test:smoke` 检查 4177 的生产包。CI 每次推送和合并请求执行，夜间及手动执行另跑 WebKit 核心流程。
- 数据库测试使用一次性空库，覆盖权限、过期写入、回执、两表回滚和并发。绝不要指定业务库。每轮使用新的容器，测试后停止本轮容器。此命令不涉及已链接的 Supabase 项目。

```bash
docker run --rm -d --name gresume-test-db -e POSTGRES_DB=resume_p0 -e POSTGRES_PASSWORD=local_test -p 127.0.0.1:56491:5432 postgres:17
docker exec gresume-test-db pg_isready -U postgres -d resume_p0
P0_DATABASE_URL=postgresql://postgres:local_test@127.0.0.1:56491/resume_p0 pnpm test:db
docker stop gresume-test-db
```

浏览器合成账户不能替代真实邮件回调、双端实时同步和远端权限验收。发布前按[自托管指南](../docs/self-hosting.md)使用独立测试账户检查这些链路。

## 本地耗时与异常

需要排查时，在当前站点控制台运行 `sessionStorage.setItem('gresume:diagnostics', '1')` 后刷新。复现后用 `window.gresumeDiagnostics()` 读取本页最新 100 条样本。`request` 是 Supabase 返回响应头的耗时，`save` 是云端简历事务到校验回执的耗时，`lcp` 是浏览器报告的候选值。渲染、脚本、入口和未处理的 Promise 异常仅记类型。无 URL、文本、身份或错误栈，不发送到外部。运行 `sessionStorage.removeItem('gresume:diagnostics')` 后刷新关闭。刷新也会清空样本。
