# 项目重构路径对照

按[执行阶段](2026-12-22-project-organization.md)列出迁移前工作树中 209 个文件的主要去向。路径从仓库根目录算起。实现拆成多个文件时，下表列出主文件，拆出的职责见各阶段说明。原地调整内部导入的文件不列入表中。

## 1. 公开指南（27 个文件）

目录、内容和增强脚本分别维护。范例链接移入 examples/sample-links.tsx，模板列表移入 templates/list.tsx，写作正文移入 writing/article.tsx。客户端入口表位于 layout/client-entries.ts。

| 原路径                                    | 现路径                                         |
| ----------------------------------------- | ---------------------------------------------- |
| `src/guides/__SPEC__/navigation.test.tsx` | `src/guides/examples/__SPEC__/search.test.tsx` |
| `src/guides/application-sheet.tsx`        | `src/guides/writing/application-sheet.tsx`     |
| `src/guides/articles.ts`                  | `src/guides/catalog/articles.ts`               |
| `src/guides/content.tsx`                  | `src/guides/layout/pages.tsx`                  |
| `src/guides/examples.tsx`                 | `src/guides/examples/directory.tsx`            |
| `src/guides/featured.ts`                  | `src/guides/catalog/featured.ts`               |
| `src/guides/guide-body.tsx`               | `src/guides/layout/guide-body.tsx`             |
| `src/guides/optimization.tsx`             | `src/guides/optimization/guide.tsx`            |
| `src/guides/pdf-observations.ts`          | `src/guides/catalog/pdf-observations.ts`       |
| `src/guides/pdf-study.tsx`                | `src/guides/writing/pdf-study.tsx`             |
| `src/guides/resume-example.tsx`           | `src/guides/examples/detail.tsx`               |
| `src/guides/revision-demo.ts`             | `src/guides/optimization/demo.ts`              |
| `src/guides/revision-sketches.tsx`        | `src/guides/optimization/sketches.tsx`         |
| `src/guides/samples.ts`                   | `src/guides/catalog/samples/catalog.ts`        |
| `src/guides/samples/campus.ts`            | `src/guides/catalog/samples/campus.ts`         |
| `src/guides/samples/engineering.ts`       | `src/guides/catalog/samples/engineering.ts`    |
| `src/guides/samples/management.ts`        | `src/guides/catalog/samples/management.ts`     |
| `src/guides/samples/operations.ts`        | `src/guides/catalog/samples/operations.ts`     |
| `src/guides/samples/product.ts`           | `src/guides/catalog/samples/product.ts`        |
| `src/guides/search.ts`                    | `src/guides/examples/search.ts`                |
| `src/guides/stationery.tsx`               | `src/guides/layout/stationery.tsx`             |
| `src/guides/template-detail.tsx`          | `src/guides/templates/detail.tsx`              |
| `src/guides/template-viewer.ts`           | `src/guides/templates/viewer.ts`               |
| `src/guides/templates.tsx`                | `src/guides/templates/directory.tsx`           |
| `src/guides/workshop.tsx`                 | `src/guides/writing/workshop.tsx`              |
| `src/guides/writing-preview.ts`           | `src/guides/writing/preview.ts`                |
| `src/guides/writing.tsx`                  | `src/guides/writing/directory.tsx`             |

## 2. 岗位定制（4 个文件）

变更规则与测试一起迁移。限制值和纯类型移入 lib/jd-variant，结构化响应解析和改写请求移入 lib/llm。富文本组件保留已有外部入口。

| 原路径                                                              | 现路径                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------ |
| `src/components/jd-variant/utils/__SPEC__/rewrite-response.test.ts` | `src/lib/jd-variant/__SPEC__/rewrite-response.test.ts` |
| `src/components/jd-variant/utils/apply-changes.ts`                  | `src/lib/jd-variant/apply-changes.ts`                  |
| `src/components/jd-variant/utils/editable-view.ts`                  | `src/lib/jd-variant/editable-view.ts`                  |
| `src/components/jd-variant/utils/parse-response.ts`                 | `src/lib/jd-variant/parse-response.ts`                 |

## 3. 业务规则与流程（80 个文件）

跟进规则和状态标签、公司缓存、组件订阅分别维护。文档通知留在保存方，评论线程与选区分组。图片上传节点的定义移入 lib/collaboration/richtext/extensions，挂载视图仍由编辑器负责。

| 原路径                                                                              | 现路径                                                                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/components/tiptap-node/horizontal-rule-node/horizontal-rule-node-extension.ts` | `src/lib/collaboration/richtext/extensions/horizontal-rule.ts`                         |
| `src/features/experience-sources/original-preview/pdf-engine.ts`                    | `src/lib/experience-sources/file-view/pdf-engine.ts`                                   |
| `src/features/experience-sources/original-preview/pdf-page-cache.ts`                | `src/features/experience-sources/original-preview/pdf/pdf-page-cache.ts`               |
| `src/features/experience-sources/original-preview/pdf-preview.tsx`                  | `src/features/experience-sources/original-preview/pdf/pdf-preview.tsx`                 |
| `src/features/experience-sources/original-preview/spreadsheet-preview.css`          | `src/features/experience-sources/original-preview/spreadsheet/spreadsheet-preview.css` |
| `src/features/experience-sources/original-preview/spreadsheet-preview.tsx`          | `src/features/experience-sources/original-preview/spreadsheet/spreadsheet-preview.tsx` |
| `src/features/experience-sources/original-preview/use-pdf-preview.ts`               | `src/features/experience-sources/original-preview/pdf/use-pdf-preview.ts`              |
| `src/features/resume-comments/anchors/document.ts`                                  | `src/lib/resume-comments/document.ts`                                                  |
| `src/features/resume-comments/api/working-document-sync.ts`                         | `src/store/resume/working-document-sync.ts`                                            |
| `src/features/resume-comments/components/comment-body.tsx`                          | `src/features/resume-comments/components/threads/comment-body.tsx`                     |
| `src/features/resume-comments/components/comment-bookmark.tsx`                      | `src/features/resume-comments/components/threads/comment-bookmark.tsx`                 |
| `src/features/resume-comments/components/comment-composer.tsx`                      | `src/features/resume-comments/components/composer/comment-composer.tsx`                |
| `src/features/resume-comments/components/comment-source-selector.tsx`               | `src/features/resume-comments/components/composer/comment-source-selector.tsx`         |
| `src/features/resume-comments/components/comment-status-bar.tsx`                    | `src/features/resume-comments/components/composer/comment-status-bar.tsx`              |
| `src/features/resume-comments/components/comment-surface.tsx`                       | `src/features/resume-comments/components/panel/comment-surface.tsx`                    |
| `src/features/resume-comments/components/comment-tree.tsx`                          | `src/features/resume-comments/components/threads/tree.tsx`                             |
| `src/features/resume-comments/components/comment-tree/comment-node/index.tsx`       | `src/features/resume-comments/components/threads/comment-tree/comment-node/index.tsx`  |
| `src/features/resume-comments/components/comment-tree/comment-tree/index.tsx`       | `src/features/resume-comments/components/threads/comment-tree/comment-tree/index.tsx`  |
| `src/features/resume-comments/components/comment-tree/index.tsx`                    | `src/features/resume-comments/components/threads/comment-tree/index.tsx`               |
| `src/features/resume-comments/components/comment-tree/tree-model.ts`                | `src/features/resume-comments/components/threads/comment-tree/tree-model.ts`           |
| `src/features/resume-comments/components/comments-panel-content.tsx`                | `src/features/resume-comments/components/panel/comments-panel-content.tsx`             |
| `src/features/resume-comments/components/comments-panel.tsx`                        | `src/features/resume-comments/components/panel/comments-panel.tsx`                     |
| `src/features/resume-comments/components/highlight-overlay.tsx`                     | `src/features/resume-comments/components/selection/highlight-overlay.tsx`              |
| `src/features/resume-comments/components/highlight-rects.ts`                        | `src/features/resume-comments/components/selection/highlight-rects.ts`                 |
| `src/features/resume-comments/components/relink-status-alert.tsx`                   | `src/features/resume-comments/components/selection/relink-status-alert.tsx`            |
| `src/features/resume-comments/components/selection-action.tsx`                      | `src/features/resume-comments/components/selection/selection-action.tsx`               |
| `src/features/resume-comments/components/thread-detail.tsx`                         | `src/features/resume-comments/components/threads/thread-detail.tsx`                    |
| `src/features/resume-comments/components/thread-list.tsx`                           | `src/features/resume-comments/components/threads/thread-list.tsx`                      |
| `src/features/resume-comments/components/thread-picker.tsx`                         | `src/features/resume-comments/components/threads/thread-picker.tsx`                    |
| `src/features/tracker/__SPEC__/filtering.test.ts`                                   | `src/lib/tracker/__SPEC__/filtering.test.ts`                                           |
| `src/features/tracker/__SPEC__/workflow.test.ts`                                    | `src/lib/tracker/__SPEC__/workflow.test.ts`                                            |
| `src/features/tracker/account-scope.ts`                                             | `src/store/tracker/account-scope.ts`                                                   |
| `src/features/tracker/activities.ts`                                                | `src/lib/tracker/activities.ts`                                                        |
| `src/features/tracker/company-reads.ts`                                             | `src/store/tracker/company-reads.ts`                                                   |
| `src/features/tracker/errors.ts`                                                    | `src/lib/tracker/errors.ts`                                                            |
| `src/features/tracker/filtering.ts`                                                 | `src/lib/tracker/filtering.ts`                                                         |
| `src/features/tracker/follow-up.ts`                                                 | `src/lib/tracker/follow-up.ts`                                                         |
| `src/features/tracker/submission-types.ts`                                          | `src/lib/tracker/submission-types.ts`                                                  |
| `src/features/tracker/types.ts`                                                     | `src/lib/tracker/types.ts`                                                             |
| `src/features/tracker/workflow.ts`                                                  | `src/lib/tracker/workflow.ts`                                                          |
| `src/hooks/collab/__SPEC__/sync.test.ts`                                            | `src/lib/automerge/document/operations/__SPEC__/sync.test.ts`                          |
| `src/hooks/collab/__SPEC__/write-ops.test.ts`                                       | `src/lib/automerge/document/operations/__SPEC__/write-ops.test.ts`                     |
| `src/hooks/collab/apply-write-ops.core.ts`                                          | `src/lib/automerge/document/operations/apply-write-ops.core.ts`                        |
| `src/hooks/collab/apply-write-ops.ts`                                               | `src/lib/automerge/document/operations/apply-write-ops.ts`                             |
| `src/hooks/collab/classify-leaf.ts`                                                 | `src/lib/automerge/document/operations/classify-leaf.ts`                               |
| `src/hooks/collab/write-plan.ts`                                                    | `src/lib/automerge/document/operations/write-plan.ts`                                  |
| `src/hooks/form-remote-sync.ts`                                                     | `src/lib/automerge/document/operations/form-remote-sync.ts`                            |
| `src/lib/ai/agent/__SPEC__/conversation.test.ts`                                    | `src/lib/ai/agent/context/__SPEC__/conversation.test.ts`                               |
| `src/lib/ai/agent/__SPEC__/evidence-tools.test.ts`                                  | `src/lib/ai/agent/evidence/__SPEC__/evidence-tools.test.ts`                            |
| `src/lib/ai/agent/__SPEC__/messages.test.ts`                                        | `src/lib/ai/agent/messages/__SPEC__/messages.test.ts`                                  |
| `src/lib/ai/agent/__SPEC__/overview.test.ts`                                        | `src/lib/ai/agent/reading/__SPEC__/overview.test.ts`                                   |
| `src/lib/ai/agent/__SPEC__/reading.test.ts`                                         | `src/lib/ai/agent/reading/__SPEC__/reading.test.ts`                                    |
| `src/lib/ai/agent/account-overview.ts`                                              | `src/lib/ai/agent/reading/account-overview.ts`                                         |
| `src/lib/ai/agent/build-context.ts`                                                 | `src/lib/ai/agent/context/build-context.ts`                                            |
| `src/lib/ai/agent/citation-evidence.ts`                                             | `src/lib/ai/agent/evidence/citation-evidence.ts`                                       |
| `src/lib/ai/agent/compact-context.ts`                                               | `src/lib/ai/agent/context/compact-context.ts`                                          |
| `src/lib/ai/agent/context-budget.ts`                                                | `src/lib/ai/agent/context/context-budget.ts`                                           |
| `src/lib/ai/agent/context-events.ts`                                                | `src/lib/ai/agent/context/context-events.ts`                                           |
| `src/lib/ai/agent/conversation-context.ts`                                          | `src/lib/ai/agent/context/conversation-context.ts`                                     |
| `src/lib/ai/agent/evidence-tools.ts`                                                | `src/lib/ai/agent/evidence/evidence-tools.ts`                                          |
| `src/lib/ai/agent/experience-file-input.ts`                                         | `src/lib/ai/agent/reading/experience-file-input.ts`                                    |
| `src/lib/ai/agent/experience-read-result.ts`                                        | `src/lib/ai/agent/reading/experience-read-result.ts`                                   |
| `src/lib/ai/agent/experience-read-tool.ts`                                          | `src/lib/ai/agent/reading/experience-read-tool.ts`                                     |
| `src/lib/ai/agent/prune-context.ts`                                                 | `src/lib/ai/agent/context/prune-context.ts`                                            |
| `src/lib/ai/agent/retain-citation-evidence.ts`                                      | `src/lib/ai/agent/evidence/retain-citation-evidence.ts`                                |
| `src/lib/ai/agent/serialize-tool-value.ts`                                          | `src/lib/ai/agent/messages/serialize-tool-value.ts`                                    |
| `src/lib/ai/agent/step-context.ts`                                                  | `src/lib/ai/agent/context/step-context.ts`                                             |
| `src/lib/ai/agent/to-message-parts.ts`                                              | `src/lib/ai/agent/messages/to-message-parts.ts`                                        |
| `src/lib/ai/agent/to-model-messages.ts`                                             | `src/lib/ai/agent/messages/to-model-messages.ts`                                       |
| `src/lib/ai/agent/tool-read-budget.ts`                                              | `src/lib/ai/agent/reading/tool-read-budget.ts`                                         |
| `src/store/tracker/workflow-save/field-writes.ts`                                   | `src/store/tracker/workflow-save/commands/field-writes.ts`                             |
| `src/store/tracker/workflow-save/job-counts.ts`                                     | `src/store/tracker/workflow-save/queries/job-counts.ts`                                |
| `src/store/tracker/workflow-save/job-details.ts`                                    | `src/store/tracker/workflow-save/queries/job-details.ts`                               |
| `src/store/tracker/workflow-save/job-lifecycle.ts`                                  | `src/store/tracker/workflow-save/commands/job-lifecycle.ts`                            |
| `src/store/tracker/workflow-save/job-page-merge.ts`                                 | `src/store/tracker/workflow-save/queries/job-page-merge.ts`                            |
| `src/store/tracker/workflow-save/job-pages.ts`                                      | `src/store/tracker/workflow-save/queries/job-pages.ts`                                 |
| `src/store/tracker/workflow-save/job-query.ts`                                      | `src/store/tracker/workflow-save/queries/job-query.ts`                                 |
| `src/store/tracker/workflow-save/submission-actions.ts`                             | `src/store/tracker/workflow-save/commands/submission-actions.ts`                       |
| `src/store/tracker/workflow-save/workflow-actions.ts`                               | `src/store/tracker/workflow-save/commands/workflow-actions.ts`                         |
| `src/store/tracker/workflow-save/workflow-drafts.ts`                                | `src/store/tracker/workflow-save/commands/workflow-drafts.ts`                          |

## 4. 路由和页面（89 个文件）

路由准备、编辑器钩子、简历库、分析工具、会话与工作台外壳按用户操作分组。工具图标和对应测试由 components/ai 维护。

| 原路径                                                                               | 现路径                                                                                          |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `src/components/dashboard/__SPEC__/account-menu.test.tsx`                            | `src/components/layout/workspace/account/__SPEC__/account-menu.test.tsx`                        |
| `src/components/dashboard/__SPEC__/dashboard.test.tsx`                               | `src/components/layout/workspace/__SPEC__/dashboard.test.tsx`                                   |
| `src/components/dashboard/account-menu.tsx`                                          | `src/components/layout/workspace/account/account-menu.tsx`                                      |
| `src/components/dashboard/app-sidebar.tsx`                                           | `src/components/layout/workspace/navigation/app-sidebar.tsx`                                    |
| `src/components/dashboard/assistant-entry.tsx`                                       | `src/components/layout/workspace/navigation/assistant-entry.tsx`                                |
| `src/components/dashboard/changelog-indicator/index.tsx`                             | `src/components/layout/workspace/account/changelog-indicator/index.tsx`                         |
| `src/components/dashboard/const.ts`                                                  | `src/components/layout/workspace/navigation/const.ts`                                           |
| `src/components/dashboard/header-layout.tsx`                                         | `src/components/layout/workspace/header/header-layout.tsx`                                      |
| `src/components/dashboard/load-nav-user.ts`                                          | `src/components/layout/workspace/account/load-nav-user.ts`                                      |
| `src/components/dashboard/nav-options.tsx`                                           | `src/components/layout/workspace/navigation/nav-options.tsx`                                    |
| `src/components/dashboard/nav-user.tsx`                                              | `src/components/layout/workspace/account/nav-user.tsx`                                          |
| `src/components/dashboard/site-header.tsx`                                           | `src/components/layout/workspace/header/site-header.tsx`                                        |
| `src/components/dashboard/star-count.tsx`                                            | `src/components/layout/workspace/header/star-count.tsx`                                         |
| `src/components/layout/dashboard-opening.tsx`                                        | `src/components/layout/workspace/dashboard-opening.tsx`                                         |
| `src/components/layout/dashboard-shell.tsx`                                          | `src/components/layout/workspace/dashboard-shell.tsx`                                           |
| `src/components/layout/load-dashboard-shell.ts`                                      | `src/components/layout/workspace/load-dashboard-shell.ts`                                       |
| `src/hooks/use-ai-quota.ts`                                                          | `src/components/quota/use-ai-quota.ts`                                                          |
| `src/hooks/use-changelog-status.ts`                                                  | `src/features/changelog/use-changelog-status.ts`                                                |
| `src/hooks/use-resolved-resume-template.ts`                                          | `src/features/resume-preview/use-resolved-resume-template.ts`                                   |
| `src/lib/supabase/resume/create-template.ts`                                         | `src/lib/supabase/resume/templates/create-template.ts`                                          |
| `src/lib/supabase/resume/dashboard-cards.ts`                                         | `src/lib/supabase/resume/list/dashboard-cards.ts`                                               |
| `src/lib/supabase/resume/library.ts`                                                 | `src/lib/supabase/resume/list/library.ts`                                                       |
| `src/lib/supabase/resume/summaries.ts`                                               | `src/lib/supabase/resume/list/summaries.ts`                                                     |
| `src/lib/supabase/resume/template-binding.ts`                                        | `src/lib/supabase/resume/templates/template-binding.ts`                                         |
| `src/lib/utils/tool-icons.tsx`                                                       | `src/components/ai/tool-icons.tsx`                                                              |
| `src/pages/assistant/hooks/canvas-resources.ts`                                      | `src/pages/assistant/hooks/canvas/canvas-resources.ts`                                          |
| `src/pages/assistant/hooks/canvas-resume.ts`                                         | `src/pages/assistant/hooks/canvas/canvas-resume.ts`                                             |
| `src/pages/assistant/hooks/conversation-reads.ts`                                    | `src/pages/assistant/hooks/conversation/conversation-reads.ts`                                  |
| `src/pages/assistant/hooks/use-canvas-model.ts`                                      | `src/pages/assistant/hooks/canvas/use-canvas-model.ts`                                          |
| `src/pages/assistant/hooks/use-canvas-preview.ts`                                    | `src/pages/assistant/hooks/canvas/use-canvas-preview.ts`                                        |
| `src/pages/assistant/hooks/use-chat-stream/execute-send.ts`                          | `src/pages/assistant/hooks/use-chat-stream/send/execute-send.ts`                                |
| `src/pages/assistant/hooks/use-chat-stream/interruption.ts`                          | `src/pages/assistant/hooks/use-chat-stream/response/interruption.ts`                            |
| `src/pages/assistant/hooks/use-chat-stream/load-run-sources.ts`                      | `src/pages/assistant/hooks/use-chat-stream/prepare/load-run-sources.ts`                         |
| `src/pages/assistant/hooks/use-chat-stream/messages.ts`                              | `src/pages/assistant/hooks/use-chat-stream/response/messages.ts`                                |
| `src/pages/assistant/hooks/use-chat-stream/prepare-history.ts`                       | `src/pages/assistant/hooks/use-chat-stream/prepare/prepare-history.ts`                          |
| `src/pages/assistant/hooks/use-chat-stream/prepare-sources.ts`                       | `src/pages/assistant/hooks/use-chat-stream/prepare/prepare-sources.ts`                          |
| `src/pages/assistant/hooks/use-chat-stream/stream-response.ts`                       | `src/pages/assistant/hooks/use-chat-stream/response/stream-response.ts`                         |
| `src/pages/assistant/hooks/use-chat-stream/use-compaction.ts`                        | `src/pages/assistant/hooks/use-chat-stream/prepare/use-compaction.ts`                           |
| `src/pages/assistant/hooks/use-chat-stream/use-queue-actions.ts`                     | `src/pages/assistant/hooks/use-chat-stream/queue/use-queue-actions.ts`                          |
| `src/pages/assistant/hooks/use-chat-stream/use-queue-drain.ts`                       | `src/pages/assistant/hooks/use-chat-stream/queue/use-queue-drain.ts`                            |
| `src/pages/assistant/hooks/use-chat-stream/use-run-send.ts`                          | `src/pages/assistant/hooks/use-chat-stream/send/use-run-send.ts`                                |
| `src/pages/assistant/hooks/use-chat-stream/use-send-actions.ts`                      | `src/pages/assistant/hooks/use-chat-stream/send/use-send-actions.ts`                            |
| `src/pages/assistant/hooks/use-composer-context.ts`                                  | `src/pages/assistant/hooks/composer/use-composer-context.ts`                                    |
| `src/pages/assistant/hooks/use-composer-uploads.ts`                                  | `src/pages/assistant/hooks/composer/use-composer-uploads.ts`                                    |
| `src/pages/assistant/hooks/use-conversation-search.ts`                               | `src/pages/assistant/hooks/conversation/use-conversation-search.ts`                             |
| `src/pages/assistant/hooks/use-experience-handoff.ts`                                | `src/pages/assistant/hooks/composer/use-experience-handoff.ts`                                  |
| `src/pages/assistant/hooks/use-message-row-keys.ts`                                  | `src/pages/assistant/hooks/conversation/use-message-row-keys.ts`                                |
| `src/pages/assistant/hooks/use-message-target.ts`                                    | `src/pages/assistant/hooks/conversation/use-message-target.ts`                                  |
| `src/pages/assistant/hooks/use-source-scope.ts`                                      | `src/pages/assistant/hooks/composer/use-source-scope.ts`                                        |
| `src/pages/optimize/components/advanced-tools/job-description/analysis-trace.tsx`    | `src/pages/optimize/components/advanced-tools/job-description/analysis/analysis-trace.tsx`      |
| `src/pages/optimize/components/advanced-tools/job-description/analyze.ts`            | `src/pages/optimize/components/advanced-tools/job-description/analysis/analyze.ts`              |
| `src/pages/optimize/components/advanced-tools/job-description/compare.ts`            | `src/pages/optimize/components/advanced-tools/job-description/comparison/compare.ts`            |
| `src/pages/optimize/components/advanced-tools/job-description/comparison-result.tsx` | `src/pages/optimize/components/advanced-tools/job-description/comparison/comparison-result.tsx` |
| `src/pages/optimize/components/advanced-tools/job-description/keywords.ts`           | `src/pages/optimize/components/advanced-tools/job-description/comparison/keywords.ts`           |
| `src/pages/optimize/components/advanced-tools/job-description/local-comparison.tsx`  | `src/pages/optimize/components/advanced-tools/job-description/comparison/local-comparison.tsx`  |
| `src/pages/resume/editor/hooks/__SPEC__/collaboration.test.ts`                       | `src/pages/resume/editor/hooks/collaboration/__SPEC__/collaboration.test.ts`                    |
| `src/pages/resume/editor/hooks/__SPEC__/panel.test.ts`                               | `src/pages/resume/editor/hooks/collaboration/__SPEC__/panel.test.ts`                            |
| `src/pages/resume/editor/hooks/__SPEC__/use-editor-snapshot.test.tsx`                | `src/pages/resume/editor/hooks/document/__SPEC__/use-editor-snapshot.test.tsx`                  |
| `src/pages/resume/editor/hooks/paper-editing.css`                                    | `src/pages/resume/editor/hooks/paper/paper-editing.css`                                         |
| `src/pages/resume/editor/hooks/use-check-layout.ts`                                  | `src/pages/resume/editor/hooks/checks/use-check-layout.ts`                                      |
| `src/pages/resume/editor/hooks/use-collaboration-panel-value.ts`                     | `src/pages/resume/editor/hooks/collaboration/use-collaboration-panel-value.ts`                  |
| `src/pages/resume/editor/hooks/use-config-broadcast.ts`                              | `src/pages/resume/editor/hooks/collaboration/use-config-broadcast.ts`                           |
| `src/pages/resume/editor/hooks/use-editor-snapshot.ts`                               | `src/pages/resume/editor/hooks/document/use-editor-snapshot.ts`                                 |
| `src/pages/resume/editor/hooks/use-paper-editing.ts`                                 | `src/pages/resume/editor/hooks/paper/use-paper-editing.ts`                                      |
| `src/pages/resume/editor/hooks/use-realtime-collaboration-ui.ts`                     | `src/pages/resume/editor/hooks/collaboration/use-realtime-collaboration-ui.ts`                  |
| `src/pages/resume/editor/hooks/use-remote-collaboration-action.ts`                   | `src/pages/resume/editor/hooks/collaboration/use-remote-collaboration-action.ts`                |
| `src/pages/resume/editor/hooks/use-resume-checks.ts`                                 | `src/pages/resume/editor/hooks/checks/use-resume-checks.ts`                                     |
| `src/pages/resume/editor/hooks/use-resume-display-name.ts`                           | `src/pages/resume/editor/hooks/document/use-resume-display-name.ts`                             |
| `src/pages/resume/editor/hooks/use-resume-loader/__SPEC__/loader.test.ts`            | `src/pages/resume/editor/hooks/document/use-resume-loader/__SPEC__/loader.test.ts`              |
| `src/pages/resume/editor/hooks/use-resume-loader/appearance.ts`                      | `src/pages/resume/editor/hooks/document/use-resume-loader/appearance.ts`                        |
| `src/pages/resume/editor/hooks/use-resume-loader/document-url.ts`                    | `src/pages/resume/editor/hooks/document/use-resume-loader/document-url.ts`                      |
| `src/pages/resume/editor/hooks/use-resume-loader/index.ts`                           | `src/pages/resume/editor/hooks/document/use-resume-loader/index.ts`                             |
| `src/pages/resume/editor/hooks/use-resume-loader/lifecycle.ts`                       | `src/pages/resume/editor/hooks/document/use-resume-loader/lifecycle.ts`                         |
| `src/pages/resume/editor/hooks/use-resume-loader/loader.ts`                          | `src/pages/resume/editor/hooks/document/use-resume-loader/loader.ts`                            |
| `src/pages/resume/editor/hooks/use-resume-loader/owner.ts`                           | `src/pages/resume/editor/hooks/document/use-resume-loader/owner.ts`                             |
| `src/pages/resume/editor/hooks/use-resume-loader/reuse.ts`                           | `src/pages/resume/editor/hooks/document/use-resume-loader/reuse.ts`                             |
| `src/pages/resume/editor/hooks/use-resume-loader/route.ts`                           | `src/pages/resume/editor/hooks/document/use-resume-loader/route.ts`                             |
| `src/pages/resume/editor/hooks/use-scroll-sync.ts`                                   | `src/pages/resume/editor/hooks/collaboration/use-scroll-sync.ts`                                |
| `src/pages/resume/editor/hooks/use-scroll-to-section.ts`                             | `src/pages/resume/editor/hooks/paper/use-scroll-to-section.ts`                                  |
| `src/pages/resume/editor/hooks/use-section-toggle-broadcast.ts`                      | `src/pages/resume/editor/hooks/collaboration/use-section-toggle-broadcast.ts`                   |
| `src/pages/resume/editor/hooks/use-tab-drawer-broadcast.ts`                          | `src/pages/resume/editor/hooks/collaboration/use-tab-drawer-broadcast.ts`                       |
| `src/pages/resume/editor/hooks/use-template-catalog-entry.ts`                        | `src/pages/resume/editor/hooks/templates/use-template-catalog-entry.ts`                         |
| `src/pages/resume/editor/hooks/use-template-switch-session.ts`                       | `src/pages/resume/editor/hooks/templates/use-template-switch-session.ts`                        |
| `src/routes/editor-opening.ts`                                                       | `src/routes/editor/opening.ts`                                                                  |
| `src/routes/editor-toolbar.tsx`                                                      | `src/routes/editor/toolbar.tsx`                                                                 |
| `src/routes/editor.ts`                                                               | `src/routes/editor/entry.ts`                                                                    |
| `src/routes/load-editor.ts`                                                          | `src/routes/editor/load.ts`                                                                     |
| `src/store/resume-library/library-cache.ts`                                          | `src/store/resume-library/library/cache-model.ts`                                               |
| `src/store/resume-library/library/cache.ts`                                          | `src/store/resume-library/library/load-cache.ts`                                                |

## 5. 工程和跨端（9 个文件）

构建命令保持不变。共享 JSON 读取器与模型超时约定分别位于 supabase/functions/shared/bounded-json.ts 和 model-timeout.ts。

| 原路径                                               | 现路径                                                  |
| ---------------------------------------------------- | ------------------------------------------------------- |
| `scripts/build-first-resume.mjs`                     | `scripts/public-pages/first-resume.mjs`                 |
| `scripts/page-boundaries.mjs`                        | `scripts/architecture/page-boundaries.mjs`              |
| `scripts/render-public-pages.mjs`                    | `scripts/public-pages/render.mjs`                       |
| `scripts/workspace-chunks.ts`                        | `scripts/workspace/chunks.ts`                           |
| `scripts/workspace-icons.ts`                         | `scripts/workspace/icons.ts`                            |
| `scripts/workspace-opening.css`                      | `scripts/workspace/opening.css`                         |
| `scripts/workspace-opening.mjs`                      | `scripts/workspace/opening.mjs`                         |
| `supabase/functions/experience-sources/constants.ts` | `supabase/functions/shared/experience-source-bucket.ts` |
| `supabase/functions/job-submissions/files.ts`        | `supabase/functions/shared/submission-file.ts`          |
