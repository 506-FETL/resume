# 连接上限与实际使用

```sql
show max_connections;

select state, count(*) as connections
from pg_stat_activity
where backend_type = 'client backend'
group by state;
```

对照高峰与空闲时段，区分活跃、空闲和事务中空闲。核对每个进程的池大小、实例数、连接池等待时间及数据库保留连接。先定位未释放的连接和长事务。`work_mem` 可能按单个查询里的多个执行节点分配，不能用连接数乘单个配置值推算内存上限。

[Supabase 连接管理](https://supabase.com/docs/guides/platform/performance#connection-management)
