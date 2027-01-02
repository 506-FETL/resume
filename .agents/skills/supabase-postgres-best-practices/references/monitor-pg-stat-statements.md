# 用累计统计定位慢语句

只在扩展已启用且具备读取权限时使用。先按总耗时找主要负载，再区分调用频繁和单次执行慢。避免把带业务数据的 SQL 正文写入输出。

```sql
select queryid, calls, rows,
       round(total_exec_time::numeric, 2) as total_ms,
       round(mean_exec_time::numeric, 2) as mean_ms
from pg_stat_statements
where dbid = (select oid from pg_database where datname = current_database())
order by total_exec_time desc
limit 10;
```

用同一角色比较两次采样的增量，核对统计窗口有无中断。共享环境保留现有统计。再用可控数据复现具体查询。

[pg_stat_statements](https://supabase.com/docs/guides/database/extensions/pg_stat_statements)
