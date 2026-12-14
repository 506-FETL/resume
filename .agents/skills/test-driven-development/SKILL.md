---
name: test-driven-development
description: "用户明确要求 TDD 或所属项目规定测试先行时使用。"
license: MIT
metadata:
  version: "1.0.0"
  hermes:
    tags: [testing, development]
---

# 测试驱动开发

用可观察的行为定义用例。先确认失败来自目标行为缺失，再实现满足用例的改动，通过后整理并复测。修复保留可复现故障的回归用例，重构先固定现有行为。

难以选择测试边界或替身时查[测试反模式](testing-anti-patterns.md)。尊重已有修改，缺少先行失败证据时如实说明，不删除用户代码来重演过程。
