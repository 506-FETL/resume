# 从作业找到最小复现命令

版本、变量、分片数量与完整参数以 [CI 工作流](../../../../.github/workflows/ci.yml) 为准。先看失败项，再决定需要哪些依赖与后续检查。

| 作业 | 本地核对 |
| --- | --- |
| `static` | 按失败步骤运行 `node --test tests/deployment/*.test.mjs`、`pnpm format:check` 或 `pnpm typecheck`。发布元数据按对应步骤只读核对 |
| `build`、`office-preview` | 用预览配置构建，检查分包、字体与 worker 产物。Office 预览另核对隔离依赖和 `tests/office/preview.test.mjs` |
| `edge-functions` | 复用 CI 的 Deno 打包参数及 `deno test --no-config --no-lock --node-modules-dir=none supabase/functions` |
| `database` | `P0_DATABASE_URL` 只指向本机 `resume_p0`，执行 `pnpm test:db`。另查[空库重放和升级预演](../../deprecation-and-migration/references/upgrade.md) |
| `vitest`、`chromium`、`frontend-coverage` | 用 `pnpm test:unit <文件>` 缩小范围。分片按失败编号复跑，例如 `pnpm test:e2e --shard=1/2`。汇总覆盖率前核对单测和每个浏览器分片的输入 |
| `smoke`、`webkit` | 核对当前事件、浏览器版本、所用产物及站点配置，区分构建产物缺失、服务启动失败与断言失败 |

发布流程核对[正式工作流](../../../../.github/workflows/release-production.yml)中的候选身份和各作业输出。诊断生产问题时不把发布命令当作本地复现命令。
