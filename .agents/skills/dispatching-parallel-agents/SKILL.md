---
name: dispatching-parallel-agents
description: "已授权并行代理，且有可独立执行、独立验证的工作时使用。"
license: MIT
metadata:
  version: "1.0.0"
  hermes:
    tags: [agents, parallel]
---

# 分派并行任务

按数据依赖和写入范围划分职责。相互依赖或修改同一位置的任务由同一负责人协调。交代目标、允许访问的范围、禁止的副作用和需要的证据。

汇总时检查实际差异和接口兼容性，验证共同结果。工具不可用时继续可独立完成的工作。
