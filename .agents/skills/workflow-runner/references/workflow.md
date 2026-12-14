# 工作流格式

以下为格式示例。执行时使用实际存在、已经授权的角色文件。

```yaml
name: "文档复核"
agents_dir: "agency-agents-zh"
inputs:
  - name: source
    required: true
  - name: language
    required: false
    default: "简体中文"
steps:
  - id: inspect
    role: "review/editor"
    task: "核对材料中的事实和用词，材料为 {{source}}"
    output: findings
  - id: summarize
    role: "review/editor"
    task: "用{{language}}概括复核结果 {{findings}}"
    output: summary
    depends_on: [inspect]
```

会话执行使用当前模型。CLI 的 `llm`、`concurrency`、`timeout` 和 `retry` 字段不覆盖会话设置。按工作目录、父目录、工作流所在目录及项目依赖中的已授权路径查找角色定义。读取 `{agents_dir}/{role}.md` 的名称及正文，角色仅描述任务职责。

必填输入缺失时询问，选填输入优先使用默认值。检查重复 ID、未知依赖、未定义变量和循环。按 `depends_on` 的拓扑顺序执行，将 `{{变量名}}` 解析为输入或前置步骤的 `output`。依赖失败的步骤不能标成完成。独立步骤可继续，并行代理需另有授权。

需要保存产物时沿用 `.ao-output/{工作流名称}-{YYYY-MM-DD}/`，确保名称和步骤 ID 不能越出目标目录。每步结果写入 `steps/{序号}-{step_id}.md`，最终成果写入 `summary.md`。在 `metadata.json` 记录 `name`、`date`、`success` 和 `steps`，每步包含 `id`、`role`、`status`。只读任务在对话中交付。
