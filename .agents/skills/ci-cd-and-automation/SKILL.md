---
name: ci-cd-and-automation
description: 排查或调整 GResume 的 GitHub Actions、测试分片、构建产物、发布门禁和部署验收。普通业务修改只运行相关检查。
license: MIT
metadata:
  upstream: addyosmani/agent-skills
  source: https://github.com/addyosmani/agent-skills/tree/abeb209c43eb9fff62ab078d48c16d8d11d6257c/skills/ci-cd-and-automation
---

# 沿现有工作流处理 CI/CD

[CI](../../../.github/workflows/ci.yml) 和[正式发布](../../../.github/workflows/release-production.yml)决定实际步骤。先区分只读调查、改代码、推送、重跑与发布。核对目标提交和已有授权，重跑发布任务可能改变正式库、函数、域名或 Release。

## 从失败作业定位

- 固定仓库、事件、分支、SHA、运行次数、失败步骤和首个有效错误。区分失败、取消、依赖跳过和缺少产物，沿 `needs` 追到源头。日志只摘录脱敏信息。
- 核对运行时版本、锁文件、工作目录、环境变量名、权限和分片。用[对应命令](references/jobs.md)复现根因，修复后复跑失败项及受影响的汇总检查。不要靠放宽断言、跳过失败项或重试掩盖错误。
- 改缓存或并行度，先量等待时间、关键路径和最慢分片。缓存键包含会改变输出的输入。不同提交或重跑之间核对产物归属，保持失败时可诊断。

## 变更或排查发布

- 保留既有 `check` 聚合语义、分支保护和事件条件。调整作业依赖时验证成功、失败、取消与跳过。密钥只给必要的受信步骤，限制令牌权限。工作流变更用 `node --test tests/deployment/*.test.mjs` 验证。
- 区分候选构建、数据库与模板、Edge、业务字段验收、域名切换、正式巡检与 GitHub Release。按[发布脚本](../../../scripts/deployment/)核对每一步实际生效的版本。候选通过不能代替线上验收。
- 中途失败时先核对迁移账本、函数、域名指向与已验证 SHA。明确仍受影响的部分和可重试步骤。回切前端不会撤销数据库变更。核实 `verified_sha` 对应本次提交再判断后续 Release 是否应执行。
