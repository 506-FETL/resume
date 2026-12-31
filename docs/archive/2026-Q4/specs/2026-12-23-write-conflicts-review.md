# 业务写入冲突修复与全仓复审

2026-12-23 · 当前工作树 · [上轮七项](2026-12-23-aggregate-write-integrity-review.md) · [规格](2026-12-23-write-conflicts-design.md) · [实施记录](../plans/2026-12-23-write-conflicts.md)

## 判断

上轮七项均已落到相应的写入路径。领域边界比较清晰，普通编辑已经能区分用户所见原值、本次意图和数据源现值。**破坏性操作的一致性仍是薄弱环节**。最有价值的下一步是防止撤销、删除和重新生成损坏较新的内容。对这些操作，知道操作者拥有记录，还需要知道他当时看见了哪一版、打算影响哪些内容。

本次按业务动作复核 15 个领域及入口，深入追踪七个改动和下列风险，其余领域抽查关键路径。依据为工作树源码和迁移定义，未逐行检查所有文件。以下触发步骤供后续验收，尚未在浏览器、数据库或部署环境复现。测试按要求暂停。

## 继续审查发现的问题

### 高优先级一　助手撤销与重做可能覆盖人工修改

助手改过工作经历后，用户在编辑器补了一项成果。再次从画布撤销先前的建议，可能把整段经历恢复为助手修改前的内容。重做和批量操作共用这条写入路径。

- [画布模型](../../../../src/pages/assistant/utils/canvas-model.ts#L99)保留了修改前后的值。[撤销与重做](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/pages/assistant/components/assistant-canvas/change-log/use-change-actions.ts#L49)把其中一份直接交给[正文写入](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/store/resume/apply-field.ts#L33)。后者检查会话和重复保存，未要求当前内容仍等于原操作的结果。即使从最新文档开始保存，也可能写入过期的业务决定。
- 建议由简历用例比较本次涉及的字段和条目标识。撤销前核对原结果，重做前核对撤销结果。保留无关改动，遇分歧展示差异。只有实际写入后才更新对应工具状态。批量操作应列出各条结果。
- 验收覆盖同字段手改、同一经历的其他字段变化、条目移动或删除、连续两次改写后逆序撤销，以及工具记录保存结果未知。重开简历核实正文，再重新进入会话核实标记。

### 高优先级二　简历删除确认没有绑定用户看到的版本

窗口甲打开删除确认，窗口乙刚保存简历，甲继续确认。云端仍可能删掉乙刚保存的版本。本地简历库有撤销入口，助手直接删除的恢复条件更弱。

- [单份删除](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/pages/resume/components/resume-card/dialogs.tsx#L58)、[批量选择](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/pages/resume/hooks/use-library-selection.ts#L85)和[助手确认](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/flows/assistant/tools/commands/crud/resume-actions.ts#L149)传递 ID。[云端删除](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/resume/adapters/supabase/form.ts#L204)核对所有者和 ID。[本地删除](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/resume/adapters/indexeddb/mutations.ts#L151)已有原快照参数，但[列表调用](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/store/resume-library/actions/delete-resumes.ts#L52)和[助手装配](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/flows/resume/access.ts#L70)未传入该参数。
- 建议在展示确认时固定各目标的修订，最终删除时在同一事务中比较。分开返回已删除、已变化、不可用和结果未知。只清理已确认删除的当前编辑态。保留本地撤销时禁止覆盖同 ID 新记录的约束。
- 验收覆盖助手、单份、跨页批量、本地与云端混合选择。确认期间修改一份、删除一份、保留一份，核对各条结果与活动文档。旧确认不应删掉修改过的目标。

### 高优先级三　助手重新生成可能截掉另一端新增的消息

甲看到会话到第 8 条，乙继续发送了第 9、10 条。甲从第 7 条重新生成，可能连未见的两条一起删掉。助手消息片段的冲突检查只保护修改已有消息的请求。

- [重发准备](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/pages/assistant/hooks/use-chat-stream/prepare/prepare-history.ts#L92)传入起始用户消息，[消息适配器](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/assistant/adapters/supabase/messages.ts#L134)没有携带所见会话末尾或修订。[截断事务](../../../../supabase/migrations/20261013092227_truncate_ai_messages.sql)按时间和 ID 删除起点之后的整个分支。[发送](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/pages/assistant/hooks/use-chat-stream/send/execute-send.ts#L159)随后才创建替代消息，中途断线还可能留下已经截断的旧分支。
- 建议在事务内核对用户确认过的会话范围，并让截断和新用户消息写入共享一次操作结果。生成回答可在该事务后继续。更新已有消息也要纳入会话变化判断，单独比较末条 ID 会漏掉中间记录变化。
- 验收覆盖跨页重发、另一端追加或编辑、截断后断线、同操作号重试。冲突时原分支完整可读，成功时替代用户消息只出现一次。

### 中优先级一　删除资料后重试首次上传可能重建已删除资料

需要连续发生首次上传成功但回执丢失、另一端确认删除、原窗口仍持有上传输入并重试。适用于没有原来源 ID 的首次新增，已有来源换版会校验原来源是否存在。触发条件较窄，实际频率未知。

- [资料删除](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/supabase/functions/experience-sources/storage/repository.ts#L80)使[操作回执](../../../../supabase/migrations/20261114123149_experience_sources.sql#L58)随来源一起删除。[上传重试](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/experience/adapters/remote/save.ts#L47)查不到回执时仍可提交原输入，[预留事务](../../../../supabase/migrations/20261223060000_experience_write_intent.sql#L184)此时可能识别为全新请求。
- 可在未知结果且回执缺失时请用户明确选择是否新建。若要求所有客户端都拒绝已删除操作号，还需确定失效操作号的保存周期及清理边界。只保留必要标识，不保留文件、名称和正文。本轮未引入额外留存。
- 验收分别覆盖请求未送达、已上传未收到响应、删除成功、删除失败和主动重新新增。原编号不能静默重建，明确的新操作可以创建。

### 中优先级二　历史恢复在刷新后缺少完整的进度核对

[恢复用例](../../../../src/modules/resume/application/restore-version.ts)分开创建可选备份、替换正文、写恢复记录。正文更新有原修订检查，[历史页面](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/pages/history/store/history-data/version-actions.ts#L183)接收分步回调，失败时也会区分已保存的步骤。页面重载后缺少可据以查询整次操作的标识。重新发起可能重复备份，或无法直接判断恢复记录是否已经写入。没有据此认定正文会被无条件覆盖。

建议把操作号、目标版本和各步实际回执关联起来。依次在备份后、正文提交后、记录写入后中断，跨刷新检查。只补缺失步骤，当前正文再次变化时重新确认，不能用旧恢复过程覆盖新编辑。

### 两条需要明确的业务规则

- **两个上传同时完成时，哪个版本成为当前版本。** [预留和完成](../../../../supabase/migrations/20261223060000_experience_write_intent.sql)会在复用已有版本或完成上传时切换当前版本。现有语义允许后完成的上传成为当前版本。历史版本仍在，改名已独立保护。如果业务要求以最后一次明确选择为准，需另行定义换版冲突和历史版本保留方式。
- **派生深度能否在谱系未知时放行。** [派生流程](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/optimization/application/variant/generate.ts#L129)为兼容旧数据，只有确认达到[深度上限](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/optimization/domain/variant/limits.ts#L14)才阻止派生。网络读取失败和历史记录缺失都可能进入放行路径。建议先区分读取失败与历史缺项，再决定是否允许继续。当前按兼容策略处理，未改动产品规则。

## 上轮七项的实现与验收依据

| 对象               | 现在由谁决定结果                                                                                                                                                                                                                                                                                                                                                          | 恢复测试后优先核实                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 离线正文与外观     | [保存会话](https://github.com/506-FETL/resume/blob/f21d3786d37e586ee6853186e5a749fabe4ee643/src/store/resume/slices/document/offline.ts)持有已见基准。[本地事务](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/resume/adapters/indexeddb/mutations.ts#L64)用[合并规则](https://github.com/506-FETL/resume/blob/acb708e22d701cfee0e89cb57339b04273fe9f13/src/modules/resume/domain/offline-document.ts)按字段和条目身份处理，照片、模板与不兼容排序保守冲突。                                                                                       | 双窗口改经历和字体后重开。再改同一字段，确认阻止覆盖、保留可复制草稿。旧保存返回时不得改写后来输入。冲突草稿仅限当前页面会话，完整刷新前要复制。 |
| 简历和会话资料关联 | [关联界面](https://github.com/506-FETL/resume/blob/aed6f9ebaaae6159c179583acb74fc9716d5a520/src/flows/experience/relations/index.tsx)只提交本次涉及的来源。[助手队列](../../../../src/pages/assistant/store/source-scope.ts)冻结原关联，出队时[按来源提交](../../../../src/modules/assistant/application/run/sources.ts)。[事务](../../../../supabase/migrations/20261223060000_experience_write_intent.sql)核对所有者、目标、原版本、所选版本和会话限制。 | 甲取消 A，乙加 B，最终只留 B。入队后另一端换同一来源，旧意图不覆盖。重放历史消息只读原引用，缺原关联的旧队列不写关联。                           |
| 评论编辑           | [原文与修订](../../../../src/modules/review/domain/comment-edit.ts)保留至提交。[操作入口](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/flows/review/threads/hooks/use-comment-actions/use-comment-actions.ts)在准备身份前后检查，并把原修订交给服务端。                                                                                                                                                      | 先后交换实时事件与请求回执顺序。保留输入，用户比对后才能继续。原讨论已删时仍能复制未保存内容，当前会话结束后不保证保留。                         |
| 评论回滚           | [线程合并](https://github.com/506-FETL/resume/blob/8897ea9a1f3f8b3fcb46a4da1e566d9c279372c7/src/modules/review/ui/store/create-store/thread-updates.ts)按原修订和事件顺序接收更新。[视图](https://github.com/506-FETL/resume/blob/bae081773cf2a215ec24265d364461f092fece7f/src/modules/review/ui/store/create-store/thread-view.ts)在已确认数据上叠加临时改动。                                                                                                                                                           | 甲线程操作失败时乙线程新增，核对焦点、已读、计数和排序。单笔回执不能跳过未收到的事件，迟到回执不能复活已删除线程。                               |
| 简历库和版本元数据 | [差异规则](../../../../src/modules/resume/domain/metadata.ts)区分未改与清空，保留原始标签。[云端事务](../../../../supabase/migrations/20261223061000_resume_metadata_edits.sql)及本地事务只比较用户修改的字段。派生失败和重试另核对原状态和修订。                                                                                                                               | 版本改名和更换岗位交错，核对说明、标签和岗位。同字段分歧保留表单。另查普通保存、模板修补、派生重试和旧客户端直接更新。                           |
| 上传与改名         | [上传队列](https://github.com/506-FETL/resume/blob/00146e2bfc7bca0310d2a456493674f7f31f1f29/src/flows/experience/upload/queue.ts)区分换版与主动改名。[资料服务](../../../../supabase/functions/experience-sources/application/save.ts)传递改名依据。复用历史版本与完成写入遵守相同规则。                                                                                                                                                             | 文件在途时改名，完成后核对现名和历史文件。粘贴换版兼改名时模拟名称冲突。同一操作号重试不得回退名称。                                             |
| 助手消息修改       | [保存队列](https://github.com/506-FETL/resume/blob/e5fa000cc9848136a064dc00bcfae9efbb46ec58/src/pages/assistant/runtime/message-persistence.ts)保留原片段或整条原消息。[事务](../../../../supabase/migrations/20261223062000_assistant_message_edits.sql)按身份和唯一调用标识比较并替换。冲突暂停，明确采用云端记录后只处理该条。                                                                                                                    | 跨端分别更新两个工具，再重试其中一个。同片段冲突、整条文件回答变化、同一结果重放、旧草稿缺原值都要核对。恢复记录不重新执行业务动作。             |

## 其余领域和入口的核查

- **创建、导入和身份。** [创建用例](https://github.com/506-FETL/resume/blob/00146e2bfc7bca0310d2a456493674f7f31f1f29/src/modules/creation/application/submit.ts)区分已登记、已写入、待关联、待清理，恢复先查原目标。[导入](../../../../src/modules/import/application/organize.ts)先本地整理，允许联网且满足条件才调用在线分类。[账户恢复](../../../../src/modules/identity/adapters/recovery.ts)比对用户、会话及读取期间的身份变化。仍需实测账户 A→B→A 和清理失败。
- **分享和求职跟进。** [链接管理](../../../../src/modules/share/application/manage-link.ts)按原设置修订写入，[发布恢复](https://github.com/506-FETL/resume/blob/acb708e22d701cfee0e89cb57339b04273fe9f13/src/modules/share/application/publication-recovery.ts)另查操作回执。[岗位命令](../../../../src/modules/tracker/application/commands/workflow-actions.ts)等待本岗位保存，核对返回的修订与尚未保存的变化。后续需用真实双连接确认设置与访问、笔记与投递互不覆盖。
- **协作、简历和模板。** [协作会话](../../../../src/modules/collaboration/domain/session.ts)管理参与状态，[保存入口](https://github.com/506-FETL/resume/blob/8fdeced166bb3ad7cff97417ad09558da8d71373/src/store/resume/slices/sync.ts)按会话接收结果，[云端提交](../../../../supabase/migrations/20261214010000_save_resume_document.sql)比较文档版本。[模板解析](../../../../src/modules/template/application/runtime/resolve-template.ts)核对 ID 和版本，[旧绑定修补](https://github.com/506-FETL/resume/blob/00146e2bfc7bca0310d2a456493674f7f31f1f29/src/modules/resume/adapters/supabase/template-binding.ts)带原绑定。协作连接成功、简历保存成功和显示最新模板要分别核实。
- **模型与优化。** [结构化输出](../../../../src/modules/model/application/structured.ts)在要求完整时检查结束原因和内容。[流式代理](../../../../supabase/functions/llm-proxy/response/streaming-response.ts)分开处理交付开始、终止和结算。[派生写入](../../../../src/modules/resume/adapters/supabase/variants.ts)按任务状态与修订更新。需分别核实中断计费和派生稿落库。
- **工作台与服务入口。** [统计](../../../../src/modules/workspace/application/insights.ts)同轮共享业务时间。[启动服务](https://github.com/506-FETL/resume/blob/f494f3ba8587ef5148e5cda2ecb1ab631ceb3f93/server/workspace-start/handler.ts)按账户读取卡片，[文件查看](../../../../server/experience-file-view/handler.mjs)转交身份和目标，响应不缓存。[架构脚本](https://github.com/506-FETL/resume/blob/aed6f9ebaaae6159c179583acb74fc9716d5a520/scripts/architecture/review.ts)仅用于核对调用变化。公开内容、构建及部署脚本不负责决定以上业务写入。

## 发布与核验边界

先核对未发布迁移的依赖和实际账本，协调暂停旧写入口。在隔离环境按顺序应用资料、简历元数据、助手消息三份迁移，更新 `experience-sources`，随后切换前端，要求旧页面刷新。旧版 Edge 拥有服务角色，切换期间不能依赖浏览器权限阻止它绕开新规则。旧接口签名、整组关联请求和无条件写入不再兼容。回退时保留回执和已提交的数据。

恢复运行验收时，先校正[资料请求](../../../../src/modules/experience/application/__SPEC__/requests.test.ts)、[助手引用](../../../../src/modules/assistant/application/run/__SPEC__/sources.test.ts)、[历史写入](../../../../src/modules/resume/adapters/history/__SPEC__/history.test.ts)、[本地写入](../../../../src/modules/resume/adapters/indexeddb/__SPEC__/lineage.test.ts)等旧夹具。分别用实际用户和服务角色检查授权，核对拒绝旧写入、正常保存正文、派生重试和本人编辑重发。本文不能作为测试、覆盖率、数据库权限或线上行为通过的凭据。
