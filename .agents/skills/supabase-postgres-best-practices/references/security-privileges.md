# 逐层检查权限

从当前使用的数据库角色开始。先核对 schema 的 USAGE，再核对表或具体函数签名的权限。下例只读取授权状态，替换成实际目标。

```sql
select has_schema_privilege('authenticated', 'public', 'USAGE'),
       has_table_privilege('authenticated', 'public.resume_config', 'SELECT');
```

检查直接授权、角色继承和 PUBLIC 的默认权限。权限检查通过后，还要核对 RLS 对不同身份的可见行和可写行。只通过 RPC 开放的动作要额外核实函数执行者、函数内的身份判断和表是否存在旁路。需要变更权限时按仓库迁移规则限定具体角色与对象，复验允许和拒绝路径。
