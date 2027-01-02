---
name: deprecation-and-migration
description: 新增或退役数据库结构、升级历史数据、废弃 API 或清理旧路径时，核实真实消费者、升级顺序、回退范围与退出条件。
license: MIT
metadata:
  upstream: addyosmani/agent-skills
  source: https://github.com/addyosmani/agent-skills/tree/abeb209c43eb9fff62ab078d48c16d8d11d6257c/skills/deprecation-and-migration
---

# 迁移与退役

先对照[兼容与清理约定](../../../AGENTS.md#兼容与清理)。明确旧行为由谁使用、如何替代、何时能移除，以及失败后还能安全运行哪个版本。

1. **查消费者。** 搜索静态调用、动态加载、持久化文档、未结束会话、后台作业、数据库函数、触发器与 GRANT。区分历史记录、仍在线的旧客户端与仅剩测试的路径。
2. **选最短路径。** 自有系统先用数据库、Edge、前端的发布顺序解决。不要为假设中的旧库添加探测、双写、逐次预检或回退 RPC。确有并存期才分阶段扩展结构、迁移消费者和收回旧权限，注明对象和可核实的退出条件。
3. **保护已执行版本。** 保留[迁移](../../../supabase/migrations/)原文，核对[基线](../../../scripts/deployment/migrations.mjs)和[维护窗口判定](../../../scripts/deployment/migration-policy.mjs)。账本不齐先找回缺失的原文件并核对线上语句。新增版本只追加。
4. **验证数据与失败结果。** 按[升级检查](references/upgrade.md)比较空库、历史数据、部分生效与重试结果。已执行的迁移用后续修正处理。失败时暂停依赖发布，区分代码回退、数据修复与不可逆影响。
5. **退役。** 核实没有真实调用和未决操作，再按授权清理旧入口、授权、配置及测试替身。有效行为断言迁到保留入口。记录尚未满足的退出条件。
