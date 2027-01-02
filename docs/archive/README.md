# 规格、计划与验收归档

按文件原日期查阅。规格、评审与验收放在 `specs/`，实施记录放在 `plans/`，截图与测量数据跟随对应项目进入 `assets/`。同一工作的不同阶段可跨季度。已被后续方案取代的提纲也保留在这里。

| 季度            | 查阅入口                                                                              | 主要内容                                             |
| --------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 2026 年第三季度 | [规格](2026-Q3/specs/) · [实施](2026-Q3/plans/)                                       | 助手内置技能                                         |
| 2026 年第四季度 | [规格与评审](2026-Q4/specs/) · [实施](2026-Q4/plans/) · [素材与测量](2026-Q4/assets/) | 模板与分享、编辑器、职业档案、工作台、架构与工程整理 |
| 2027 年第一季度 | [规格](2027-Q1/specs/) · [实施](2027-Q1/plans/)                                       | 个人 AI 服务、全站界面与动效修订                     |

[第二轮全站界面修订](2027-Q1/specs/2027-01-02-ui-recheck-design.md)的[验收记录](2027-Q1/plans/2027-01-02-ui-recheck.md)列出 13 组修订结果及回归中发现的导航、模型下拉框问题。

[全站界面与动效修订](2027-Q1/specs/2027-01-02-interface-review-design.md)的[验收记录](2027-Q1/plans/2027-01-02-interface-review.md)按 18 组审查项记录处理结果和本地验证范围。

从[工程第一阶段](2026-Q4/plans/2026-12-24-engineering-phase-1.md)、[第二阶段](2026-Q4/plans/2026-12-24-engineering-phase-2.md)和[第三阶段](2026-Q4/plans/2026-12-24-engineering-phase-3.md)可查本地实现、资源对照与验收记录。原文中的发布、远端验证和用户审查状态仅反映记录当时的情况。

[全仓协作约定复核](2026-Q4/specs/2026-12-31-project-guidelines-design.md)的[实施记录](2026-Q4/plans/2026-12-31-project-guidelines.md)汇总第三轮审计取舍、必要保护和本地验证结果。待用户审查，前后端均未发布。

[第二轮日常操作精简](2026-Q4/specs/2026-12-31-round-two-design.md)的[实施记录](2026-Q4/plans/2026-12-31-round-two.md)列出了四批处理结果、保留的保护和升级条件。已完成本地隔离验证，待用户审查，未发布。

[四批本地精简](2026-Q4/specs/2026-12-30-reduce-defensive-work-design.md)已完成本机升级和验证，待用户审查，未发布到线上。详见[实施记录](2026-Q4/plans/2026-12-30-reduce-defensive-work.md)。

[精简生产发布](2026-Q4/specs/2026-12-25-production-jobs-design.md)的实现和验证见[一、二期实施记录](2026-Q4/plans/2026-12-25-production-jobs.md)。

[简历库第一阶段](2026-Q4/specs/2026-12-26-library-pilot-design.md)的[实施记录](2026-Q4/plans/2026-12-26-library-pilot.md)、[前后对比](../postmortems/2026-12-26-library-pilot.md)附有[首次试点数据](2026-Q4/assets/2026-12-26-library-pilot.csv)、[最终逐轮表](2026-Q4/assets/2026-12-26-library-pilot-final.csv)和[脱敏测量记录](2026-Q4/assets/2026-12-26-library-pilot-final.jsonl.gz)。

[第三批数据库与调用端简化](2026-Q4/specs/2026-12-30-database-simplification-design.md)的[迁移演练与回归记录](2026-Q4/plans/2026-12-30-database-simplification.md)包含六项改动和待发布事项。

默认搜索会跳过归档。可在仓库根目录运行 `rg --no-ignore '分页断点' docs/archive/` 查找历史资料。旧源码已迁移时，历史链接指向对应的 Git 版本。未入库的本机截图只保留位置说明。

回到[进行中的工作](../README.md)或[专题复盘](../postmortems/README.md)。

[简历库第二阶段架构复核](2026-Q4/specs/2026-12-29-library-closure-design.md)的[计划](2026-Q4/plans/2026-12-29-library-closure.md)、[验收记录](../postmortems/2026-12-29-library-closure.md)、[源码走查与本机读回](2026-Q4/assets/2026-12-29-library-closure.json)、[耗时对照](2026-Q4/assets/2026-12-29-library-closure.csv)和[原始采样](2026-Q4/assets/2026-12-29-library-closure.jsonl.gz)保留了未达标项。

[简历库第二阶段复审修复](2026-Q4/specs/2026-12-27-library-cohesion-resolution-design.md)的[执行计划](2026-Q4/plans/2026-12-27-library-cohesion-resolution.md)、[复验记录](../postmortems/2026-12-27-library-cohesion-resolution.md)和[对比数据](2026-Q4/assets/2026-12-27-library-cohesion-resolution.json)已归档。源码定位未全部达标，用户审查待进行。

[简历库第二阶段收尾](2026-Q4/specs/2026-12-26-library-cohesion-followup-design.md)的[实施计划](2026-Q4/plans/2026-12-26-library-cohesion-followup.md)、[复测数据](2026-Q4/assets/2026-12-26-library-cohesion-followup.json)和[维护与性能对照](../postmortems/2026-12-26-library-cohesion.md#收尾复核)保留后续验收结果。

[简历库第二阶段](2026-Q4/specs/2026-12-26-library-cohesion-design.md)的[实施记录](2026-Q4/plans/2026-12-26-library-cohesion.md)和[复审结果](../postmortems/2026-12-26-library-cohesion.md)附有[逐对数据](2026-Q4/assets/2026-12-26-library-cohesion.csv)、[测量记录](2026-Q4/assets/2026-12-26-library-cohesion.jsonl.gz)和[本机数据库联调](2026-Q4/assets/2026-12-26-library-cohesion-local.json)。

[架构瘦身与协作设计](2026-Q4/specs/2026-12-29-architecture-simplification-design.md)及[原计划](2026-Q4/plans/2026-12-29-architecture-simplification.md)保留首轮结果。后续改动见[复查规格](2026-Q4/specs/2026-12-29-review-closure-design.md)和[整改与本机验收](2026-Q4/plans/2026-12-29-review-closure.md)。最新迁移清单、旧版兼容和文件预览结果见[协作重连与升级复验](2026-Q4/plans/2026-12-29-rollout-recheck.md)。
