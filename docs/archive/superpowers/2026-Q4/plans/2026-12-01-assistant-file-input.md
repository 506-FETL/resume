# 经历资料原件问答实施计划

用户已批准[文件输入设计](../specs/2026-12-01-assistant-file-input-design.md)。在当前分支实施，按原件输入、页面画面和模型问答三条路径验证。

- [x] `supabase/functions/llm-proxy/` 在预留额度后按账户、会话、资料、版本获取私有原件。请求新增 `experienceFiles: {conversationId, userMessageId, sources: [{sourceId,versionId}]}`。代理上传 DeepSeek Files，按用途与期限复用，追加原件到当前用户消息，选择 Flash。核对供应商错误、重试和用量。
- [x] `src/lib/ai/agent/` 接入本轮显式附件和档案工具取得的文件引用；追问、旧消息重试和精确版本复用同一入口。文件证据链接打开对应版本，粘贴文字保留段落语义，用户不需要选择读取方式。
- [x] `src/lib/experience-sources/` 按需渲染指定文档页或工作表为图像，供模型按问题调用。PDF、Office、图片分别验证来源及页序。前端只在此次请求传输页图，历史消息保留页码和版本。
- [x] `tests/assistant-file-input/` 用独立账户和合成资料，从真实入口验证原件、图形左右关系、图例颜色、追问、旧错误重试和越权拒绝。执行格式、类型、生产构建；对照链接项目迁移账本和函数源码，部署后实测并清理临时数据。

实现已完成，浏览器和真实模型验证已完成，用户审查待进行。Supabase 已部署，站点前端与同源 Office 渲染接口待发布。见[验收记录](../specs/2026-12-01-assistant-file-input-acceptance.md)。
