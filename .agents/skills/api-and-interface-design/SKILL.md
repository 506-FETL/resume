---
name: api-and-interface-design
description: 设计或变更前端与 Edge、RPC、模型流之间的请求字段、返回结构、分页、错误语义和重试契约。
license: MIT
metadata:
  upstream: addyosmani/agent-skills
  source: https://github.com/addyosmani/agent-skills/tree/abeb209c43eb9fff62ab078d48c16d8d11d6257c/skills/api-and-interface-design
---

# 先用调用示例说明契约

从真实生产者和消费者入手。对照[业务模块](../../../src/modules/)与 [Edge 共享契约](../../../supabase/functions/shared/)，找出字段映射与校验的唯一来源。先给出一次成功和一次失败的输入、结果、已生效的操作、下一步动作。

- **输入与输出。** 区分调用者能传的字段与服务端生成的身份、时间、版本和权限。局部更新明确省略、`null`、空串与空数组各自的含义。保留现有命名及序列化格式。互斥状态可参考 [TypeScript 示例](references/types.md)。
- **边界。** 在各信任边界校验外部输入。客户端验证改善反馈，服务端独立决定权限。第三方模型输出、流事件和工具参数按实际协议解析，失败或截断不能当成空结果。只返回调用方需要的字段。
- **错误。** 沿用已有错误码和响应结构。分别处理未登录、无权限、版本冲突、请求不合法和服务失败。区分请求未提交、已提交但响应丢失与业务失败。错误中隐藏凭证、原始模型内容和内部堆栈。
- **列表。** 写清查询范围、权限、排序、同值次序、页大小与总数。用跨页匹配和末页删除验证。沿用[分页工具](../../../src/lib/transport/supabase/pagination.ts)适用的契约。
- **写入。** 按[风险分级](../../../AGENTS.md#读写风险分级)确定版本校验与事务。涉及扣减、发布或防重复创建时，才查[操作号与重试](references/retry.md)。

修改返回结构前查真实调用方、已发布客户端、测试替身和权限清单。用真实形状的合成数据验证正常、明确失败和协议异常。存在跨版本消费者再评估迁移。
