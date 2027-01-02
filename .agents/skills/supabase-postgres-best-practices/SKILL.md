---
name: supabase-postgres-best-practices
description: 定位 PostgreSQL 查询、索引、分页、连接、锁和 RLS 性能问题，或设计事务与约束。数据迁移发布顺序另查迁移专项。
license: MIT
metadata:
  upstream: supabase/agent-skills
  source: https://github.com/supabase/agent-skills/tree/c9be0e931b7930f7d02126d04774d904c381e7d7/skills/supabase-postgres-best-practices
---

# PostgreSQL 查询和事务

先还原实际角色、参数分布、数据量、排序和并发条件。区分网络等待、连接等待、锁等待和 SQL 执行时间。按证据选择下列参考。示例的表名、权限和性能数字仅作演示。

- **查询慢。** 查[执行计划](references/monitor-explain-analyze.md)、[语句统计](references/monitor-pg-stat-statements.md)和[统计信息](references/monitor-vacuum-analyze.md)。先用 `EXPLAIN`，`ANALYZE` 选项会执行语句。涉及写入、函数副作用或高开销时使用隔离样本。对比预估与实际行数、循环、缓冲区和排序，顺序扫描在小表或低选择性时可能更快。
- **索引。** 对照真实过滤与排序查[组合索引](references/query-composite-indexes.md)、[部分索引](references/query-partial-indexes.md)、[覆盖索引](references/query-covering-indexes.md)和[索引类型](references/query-index-types.md)。检查已有索引、写入成本和空间。JSONB 查[操作符与索引](references/advanced-jsonb-indexing.md)。
- **列表与批量。** 查[逐条读取](references/data-n-plus-one.md)、[游标分页](references/data-pagination.md)或[批量写入](references/data-batch-inserts.md)。保留实际产品的跳页和总数语义。用重复排序值和多页数据验证稳定顺序、页外匹配和末页删除。
- **数据完整性。** 查[约束](references/schema-constraints.md)、[外键索引](references/schema-foreign-key-indexes.md)、[短事务](references/lock-short-transactions.md)和[死锁](references/lock-deadlock-prevention.md)。按[读写风险分级](../../../AGENTS.md#读写风险分级)选择提交点，保持权限、版本与需原子生效的写入一致。
- **权限。** 查[最小授权](references/security-privileges.md)与 [RLS 执行计划](references/security-rls-performance.md)。用真实身份比较允许与拒绝结果，性能优化不能改变可见行、总数或写权限。
- **连接耗尽。** 先看活跃连接与空闲事务，再查[连接池](references/conn-pooling.md)、[连接上限](references/conn-limits.md)和[预编译语句](references/conn-prepared-statements.md)，核对所用驱动和池模式。

同一批样本复测读写代价和结果。涉及数据库行为时按[数据库测试入口](../../../tests/database/run.mjs)使用本机专用测试库。
