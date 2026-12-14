---
name: systematic-debugging
description: "故障原因不明、难以稳定复现或修复后反复出现时使用。"
license: MIT
metadata:
  version: "1.0.0"
  hermes:
    tags: [debugging]
---

# 故障排查

记录触发条件、预期和实际结果，通过对照缩小最早出现偏差的位置。用可区分假设的证据验证根因，修复后复测原场景及相关边界。

- 追查错误来源时读[根因追踪](root-cause-tracing.md)。
- 异步时序不稳定时读[条件等待](condition-based-waiting.md)。
- 需要判断多层校验职责时读[分层防护](defense-in-depth.md)。

结果与假设不符时回到证据，区分可复现事实和仍待验证的推断。
