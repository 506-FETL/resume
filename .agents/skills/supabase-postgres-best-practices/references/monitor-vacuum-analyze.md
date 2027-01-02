# 统计信息和死元组

```sql
select schemaname, relname, n_live_tup, n_dead_tup,
       last_vacuum, last_autovacuum, last_analyze, last_autoanalyze
from pg_stat_user_tables
order by n_dead_tup desc
limit 20;
```

对照近期批量写入、表大小和执行计划的估计偏差。上面的元组数为估计值。数据分布变化后统计信息可能滞后，长期未结束的事务也可能妨碍旧版本回收。先定位具体表与原因，在隔离副本中验证维护操作的效果和成本。

[PostgreSQL 日常维护](https://www.postgresql.org/docs/current/routine-vacuuming.html)
