# P0 简历保存可靠性实现计划

沿用 React、Zustand、Automerge、IndexedDB 与 Supabase。新增 Playwright 浏览器回归和 PostgreSQL 隔离测试。业务保存成功由写入层确认，所有消费者共享结果。

## 1. 浏览器回归和 CI

- [x] 在 package.json、.gitignore、tests/p0/ 和 .github/workflows/ 中保留测试入口，测试用独立浏览器和虚构 Supabase 地址，禁止访问真实数据。先复现助手误报，验证失败时没有成功记录，重试后可读回，切换和连续保存不丢失最新内容。
- [x] 推送和拉取请求运行依赖锁定安装、格式与类型检查、生产构建、浏览器测试和隔离数据库测试。仅申请读取代码的权限。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm format:check
pnpm build
pnpm exec playwright install chromium
pnpm test
```

## 2. 保存结果与双写事务

- [x] src/store/resume/apply-field.ts 和 slices/sync.ts 复用现有快照和队列，失败向助手传播，编辑器仍保留可重试状态。核对目标与会话，未就绪禁止写入。
- [x] supabase/migrations/20261214010000_save_resume_document.sql 定义 save_resume_document。src/lib/automerge/document/ 下的 persistence.ts 和 manager.ts 传递文档、字段和版本，校验返回的真实简历标识和时间，更新已确认的 heads。
- [x] 同目录 sync.ts 与 src/lib/supabase/resume/history/restore.ts 使用统一事务处理 ATS 和恢复，移除分步更新。保留备份、版本记录、评论和读缓存通知的已有顺序。

```ts
await applyResumeFieldToDocument(resumeId, 'self_evaluation', {
  content: '新版',
})
```

该调用只有在同一份简历已保存后才可完成。分别中断文档和表单写入，断言失败后读回两边均为原文。

## 3. 数据库与交付

- [x] tests/p0/ 中使用隔离 PostgreSQL 执行真实迁移，检查本人保存、跨账户拒绝、字段限制、事务回滚、冲突和重试。
- [x] 比较本地和链接项目的迁移记录。验证仅有本期版本后部署并用合成数据验证，记录前端、后端和用户审查状态。

```sh
pnpm exec supabase migration list --linked
pnpm exec supabase db push --linked --dry-run
git diff --check
```

数据库直连超时，本期使用已链接项目的 SQL 接口执行回滚演练和事务部署。实际验证步骤及前后端状态见[验收记录](../specs/2026-12-14-p0-save-reliability-acceptance.md)。
