# 连接池的适用场景

高并发的短请求如果频繁建立数据库连接，建连开销可能高于查询本身。先区分应用通过 Supabase Data API、RPC 还是直接连接 PostgreSQL。只有直连调用方才考虑自己管理连接。

- 事务池按事务归还连接，适合不依赖跨事务会话状态的短请求。检查驱动对预编译语句的要求。
- 会话池在会话期间保留连接，需要跨事务状态时核对这一条件。
- 比较峰值与空闲时段的活跃连接、获取连接等待和 SQL 耗时。连接数下降但排队时间上升时继续检查长事务和慢查询。

[Supabase 数据库连接](https://supabase.com/docs/guides/database/connecting-to-postgres)
