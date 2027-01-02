---
name: codebase-design
description: 调整模块职责、Store 与用例边界、消除跨域耦合或重复业务规则时使用。局部样式和单一字段改动无需架构评审。
license: MIT
metadata:
  upstream: mattpocock/skills
  source: https://github.com/mattpocock/skills/tree/558baad362af1352fb24c7998d758ba15ed8d581/skills/engineering/codebase-design
---

# 让修改集中在负责行为的模块

从一个真实变更开始，沿页面、Store、[业务模块](../../../src/modules/)、适配器到提交点追踪。找出为了完成同一动作，调用方还需要知道哪些顺序、权限、失败语义和重试条件。

- **看调用方。** 如果每个入口都要按同一顺序读状态、换算字段、判断权限、处理失败，把共同的不变量交给拥有这项行为的模块。独立变化的展示和持久化细节留在各自边界。
- **试着去掉一层。** 去掉包装后，调用方承担了哪些新知识？只转发参数、返回值和类型的层通常可合并。保留确实隔离外部协议、生命周期或副作用的边界。
- **验证一个变化。** 例如调整额度结算时，列出必须改动的调用者和测试。客户端可以展示余额，结算与去重由同一事务决定。避免多个 Store 再实现一份扣减规则。
- **通过公开行为测试。** 确认成功、部分生效和重试结果。跨域依赖改变时运行 `pnpm test:architecture`，再跑受影响的行为测试。

比较候选设计时，用同一个调用示例和失败情景对照调用复杂度、依赖方向和迁移成本。只在有实际取舍时展开方案。按需查[模块深度与测试](references/modules.md)和[依赖的处理方法](references/dependencies.md)。
