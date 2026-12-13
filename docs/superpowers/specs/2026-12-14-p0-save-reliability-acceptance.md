# P0 简历保存可靠性验收

日期为 2026-12-14。对应[规格](2026-12-14-p0-save-reliability-design.md)和[计划](../plans/2026-12-14-p0-save-reliability.md)。

| 项目     | 状态                                                                     |
| -------- | ------------------------------------------------------------------------ |
| 实现     | 已完成助手保存结果、文档与表单事务、长期回归和 CI 配置                   |
| 验证     | 本地 Chromium 19 项、隔离 PostgreSQL 10 个业务用例通过。已验证线上数据库 |
| 用户审查 | 待审查                                                                   |
| 前端     | 本地生产构建通过，未发布。线上旧客户端仍使用原有写入方式                 |
| 后端     | 新增迁移已部署。9 个 Edge 函数均为 ACTIVE，版本未变                      |
| CI       | 本地执行检查。未推送，GitHub Actions 尚无本次运行记录                    |

## 实际验收

1. 旧版确认卡在 IndexedDB 写入中止后仍显示“修改已完成”。修复后确认卡和工具都报告失败，来源与撤销标记保持原状。重试成功后刷新，编辑器输入框和预览均可读回。另测未就绪、等待期间切换账号或简历、连续编辑、画布撤销和重做、消息及评论同步失败。
2. 浏览器使用真实确认卡、画布、Zustand、IndexedDB、Automerge 及游客创建编辑页面。云端请求由 Playwright 在传输层隔离，测试地址为 `p0.invalid`。覆盖创建时一次提交栏目和核对编号、错误回执、同次重试保留原文和 AI 来源、ATS 旧条目编号、旧模板补齐后重新取数，以及恢复前备份、正文、版本记录分步失败。
3. 本机 PostgreSQL 17.11 应用关联迁移及本期 SQL，测试调用者权限、字段限制、初始化、旧 Base64 格式、模板与顺序、空时间和微秒时间、相同快照重试。分别让两张表在写入后抛错，确认另一连接读回两边原稿。并发首次保存及并发更新均验证第二个连接确实在等待，旧版本无法覆盖先提交的新稿。
4. 另在本机通过独立连接把数据库查询结果交给真实 `loadLiveShareSource`，模板与评论上下文使用合成数据。提交前、事务中、回滚后均读到原稿，提交后读到新版。未向外发布分享链接。
5. 依赖锁定安装、类型检查、格式检查和生产构建通过。保留已有 ESLint 警告与构建分包提示。

## 数据库部署

`supabase migration list --linked` 与 `supabase db push --linked --dry-run` 直连超时。改用 `supabase db query --linked` 逐项核对原 94 条迁移，先在完整回滚的事务内演练，确认无残留，再在同一事务中执行新函数定义、权限设置和本条迁移登记。未改写历史条目。

部署后本地与远端 95 条迁移版本一致，`20261214010000_save_resume_document.sql` 的 SQL 内容与账本记录校验一致。通过线上数据库的 authenticated 角色和合成账号完成初始化、保存、旧读取接口读回、重放、冲突、归属及表单约束失败回滚检查，临时用户、简历、文档和版本均未保留。公开客户端分别省略时间参数及传入空值调用，两次均获 HTTP 401 与数据库错误码 42501。

## 复跑

使用 Node.js 24、仓库指定的 pnpm 和 Docker。数据库用本机专用空库，运行器会拒绝其他主机或库名。以下命令中的密码仅用于临时容器。

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm format:check
pnpm typecheck
pnpm build
pnpm test
docker run --rm -d --name resume-p0-test -e POSTGRES_DB=resume_p0 -e POSTGRES_PASSWORD=local_p0_test -p 127.0.0.1:56491:5432 postgres:17
until docker exec resume-p0-test pg_isready -h 127.0.0.1 -U postgres -d resume_p0; do sleep 1; done
P0_DATABASE_URL=postgresql://postgres:local_p0_test@127.0.0.1:56491/resume_p0 pnpm test:db
docker stop resume-p0-test
```
