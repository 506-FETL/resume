# 进行中的工作

这里保留当前工作和有明确未结事项的记录。查已交付的实现、旧方案或当时的验证材料，请从[季度归档](../archive/superpowers/README.md)进入。查具体缺陷见[复盘索引](../postmortems/README.md)。

## 当前工作

[PR 审查与主分支自动发布](specs/2026-12-25-automatic-production-design.md)的进度见[实施记录](plans/2026-12-25-automatic-production.md)。

[工程整理第四阶段](specs/2026-12-24-engineering-phase-4-design.md)只调整文档。范围和验收结果见[实施记录](plans/2026-12-24-engineering-phase-4.md)。

## 待核实的交付与验收

[四批本地精简](../archive/superpowers/2026-Q4/specs/2026-12-30-reduce-defensive-work-design.md)已完成本机升级和验证，待用户审查，未发布到线上。详见[实施记录](../archive/superpowers/2026-Q4/plans/2026-12-30-reduce-defensive-work.md)。

[日常编辑和读取的精简](../archive/superpowers/2026-Q4/specs/2026-12-30-simplify-routines-design.md)已完成本地实现，用户审查和发布待进行。详见[实施记录](../archive/superpowers/2026-Q4/plans/2026-12-30-simplify-routines.md)。

[编辑、浏览和写入的简化](../archive/superpowers/2026-Q4/specs/2026-12-29-hot-paths-design.md)见[原实施记录](../archive/superpowers/2026-Q4/plans/2026-12-29-hot-paths.md)和[两项回归与七项遗漏的修复验证](../archive/superpowers/2026-Q4/plans/2026-12-29-hot-paths-followup.md)。前端与 Edge 待审查、发布。

[第三批数据库与调用端简化](../archive/superpowers/2026-Q4/specs/2026-12-30-database-simplification-design.md)已在 `resume-preview` 部署数据库和 Edge Functions，并用本地前端复验了协作恢复、撤权和分享评论的可见范围。在线 AI 等待配置密钥后再验。前端未发布，用户审查和生产发布待进行。详见[实施与验收记录](../archive/superpowers/2026-Q4/plans/2026-12-30-database-simplification.md)。

[协作与架构复查](../archive/superpowers/2026-Q4/plans/2026-12-29-review-closure.md)的后续结果见[协作重连与升级复验](../archive/superpowers/2026-Q4/plans/2026-12-29-rollout-recheck.md)。已完成本地数据库演练和隔离 Office 预览验证，用户审查与生产发布待进行。

[简历库第二阶段复审](../postmortems/2026-12-27-library-cohesion-recheck.md)的 11 项已完成[修复与复验](../postmortems/2026-12-27-library-cohesion-resolution.md)。[架构复核](../postmortems/2026-12-29-library-closure.md)记录了阅读量从 35 到 31、跨域宿主从 87 到 85 的实际结果。清理提示单题仍比第一阶段多读一份文件。按后台验收要求未重测日常 Dia 的前台交互。等待用户审查，未进入下一阶段。

以下按原文记录未结事项。继续工作前应先查后续实现和已有验证，避免重复执行。

| 事项           | 尚待核实                                                 | 原始依据                                                                                                                                              |
| -------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 面试讲述稿     | 仓库中没有外部文档副本的交付记录                         | [规格](specs/2026-08-24-gresume-interview-document-rewrite-design.md) · [计划](plans/2026-08-24-gresume-interview-document-rewrite.md)                |
| 产品路线图     | 后续期次仍有未启动的任务，产品分期与本轮工程整理分开记录 | [方向](specs/2026-10-25-product-roadmap-design.md) · [路线图](plans/2026-10-25-product-roadmap.md)                                                    |
| 产品二期       | 真实用户试用尚无结果                                     | [规格](specs/2026-10-25-product-phase-two-design.md) · [计划](plans/2026-10-25-product-phase-two.md) · [试用记录](../product-phase-two-user-study.md) |
| 产品三期       | 原生文件选择、实际投递等流程仍有未核实的实机验收项       | [规格](specs/2026-10-26-product-phase-three-design.md) · [计划](plans/2026-10-26-product-phase-three.md)                                              |
| 公司与岗位流程 | 核心实现已有验证，完整页面验收记录仍有缺口               | [规格](specs/2026-10-26-company-process-design.md) · [现行计划](plans/2026-10-28-company-process.md)                                                  |
