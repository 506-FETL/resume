---
name: code-review-skill
description: 审查 GResume 的 PR、工作区改动、业务链路或架构。按请求核对行为回归、数据一致性、权限和性能，提供可复现的发现。
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash
  - WebFetch
metadata:
  upstream: awesome-skills/code-review-skill
---

# GResume 代码审查

按 [审查范围和输出约定](../../rules/code-review.md) 确认基线。先看 [业务与读写风险分级](../../../AGENTS.md#读写风险分级)，再按影响查 [防回归清单](../../../docs/product-development-guardrails.md)。

1. 从用户操作追到决定结果的页面、Store、用例和持久化入口。检查正常结果、部分生效、失败重试，以及实际受影响的其他调用方。
2. 用代码、测试、数据库约束或运行证据核对疑点。审查权限、删除、协作、投递和 AI 额度时，核对实际提交点。普通界面状态按项目风险分级处理。
3. 给出能复现的最小场景、文件位置和影响，明确哪些仍需验证。行数、目录深度、覆盖率或通用指南中的偏好不能单独证明缺陷。

按问题选读参考材料，无需整套加载。

- 页面与状态可查 [React](reference/react.md)、[TypeScript](reference/typescript.md) 和 [CSS](reference/css-less-sass.md)。
- 跨模块和读写可查 [架构](reference/architecture-review-guide.md)、[安全](reference/security-review-guide.md)、[错误处理](reference/cross-cutting/error-handling-principles.md) 和 [并发](reference/cross-cutting/async-concurrency-patterns.md)。
- 性能可查 [性能审查](reference/performance-review-guide.md) 和 [重复查询](reference/cross-cutting/n-plus-one-queries.md)。
