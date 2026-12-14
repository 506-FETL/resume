---
name: subagent-driven-development
description: "用户要求通过代理分工实施已确认的计划时使用。"
license: MIT
metadata:
  version: "1.0.0"
  hermes:
    tags: [agents, development]
---

# 协作实施

明确每项任务的所有者、写入范围、依赖和验收条件。共享工作区内保留他人改动。子任务权限不超过主任务。

- 实施分工用[实现简报](implementer-prompt.md)。
- 需要独立复核时用[审查简报](task-reviewer-prompt.md)。

按风险复核关键接口和集成行为。以实际差异及验证记录汇总结果，区分未完成、待核实和已验证。
