---
name: supabase
description: 接入或排查 GResume 的 Supabase Auth、Data API、Storage、Realtime、Edge Functions、CLI 和迁移环境。仅 SQL 或执行计划问题查 Postgres 专项。
license: MIT
metadata:
  upstream: supabase/agent-skills
  source: https://github.com/supabase/agent-skills/tree/c9be0e931b7930f7d02126d04774d904c381e7d7/skills/supabase
---

# Supabase 接入与验证

按[发布约定](../../../AGENTS.md#提交与发布)核对项目。先对照 CLI 链接、应用的 Supabase 主机和目标环境，只记录项目标识。本地与预览使用 `resume-preview`，生产 `resume` 按明确授权处理。只读排查不产生写入或部署。不要在输出中暴露密钥、连接串、用户正文或完整请求。

## 沿实际请求定位

1. 从[客户端与传输配置](../../../src/lib/transport/supabase/)确认发往哪里、以谁的身份发出。区分浏览器预检失败、会话缺失、网关拒绝、函数业务错误和数据库权限问题。
2. 只检查相关资源。表查 Data API 暴露、角色授权和 RLS，文件查桶与对象策略，事件查订阅及清理。详见[权限和会话](references/access.md)。
3. [Edge Functions](../../../supabase/functions/) 对照 [配置](../../../supabase/config.toml)、入口、[共享鉴权](../../../supabase/functions/shared/auth/)和实际部署版本。密钥只核对名称与作用域。数据库密集函数复用[区域配置](../../../src/lib/transport/supabase/edge-functions.ts)，对比实际 `x-sb-edge-region`，单列 OPTIONS。
4. 用请求方实际角色验证正常与拒绝路径，检查页面所需的返回字段。涉及账户切换时复核旧请求、订阅和缓存不串户。服务端管理员查询无法代表用户权限。

## CLI 与迁移

命令和配置随版本变化。用 `supabase --version`、对应子命令 `--help`，必要时查[官方文档](https://supabase.com/docs)和[相关变更](https://supabase.com/changelog)。区分 CLI 登录身份、目标项目权限和数据库角色。

改表时沿用[追加迁移](../../../supabase/migrations/)与[隔离预演](../../../scripts/deployment/rehearse.mjs)。远端版本不齐时先找回原文件，对照账本。迁移、函数发布与业务验收分别核实。
