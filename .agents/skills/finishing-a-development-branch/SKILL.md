---
name: finishing-a-development-branch
description: "用户要求合并、创建 PR、处理开发分支或清理工作树时使用。"
license: MIT
metadata:
  version: "1.0.0"
  hermes:
    tags: [git, workflow]
---

# 分支交付

核对源分支、目标分支、完整差异和对应版本的验证记录。在明确授权内执行指定动作。用户尚未决定集成方式且确实需要选择时，说明相关选项的影响。

推送前跑完受影响项目的 CI 检查。合并前确认目标和冲突处理，推送、删除及覆盖历史分别确认范围。保留待审工作树。回读实际引用或 PR 状态，说明已完成的步骤和未完成的原因。
