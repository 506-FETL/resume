# 简历优化 · 原文批注和分析过程

限定在 /optimize 的交互和详情，保留现有首屏布局、评分、计费、数据归属、保存和模型校验规则。

## 原文

参照 [Grammarly 的原文定位与建议联动](https://support.grammarly.com/hc/en-us/articles/360003474732-Grammarly-Editor-user-guide)，把证据本身作为交互入口。未选中只保留对应颜色的下划线。选中后让马克笔底色从左向右展开，长段落在证据行旁显示细线荧光笔，关闭减少动效时才播放。无精确摘录时指向整个相关字段，不能挤压正文。已处理与待办区分。点击、触屏和键盘均能互相定位。

## ATS 分析

参照 [IBM Carbon 进度指示](https://carbondesignsystem.com/components/progress-indicator/usage/)，保留桌面弹窗和手机抽屉。显示当前简历和真实阶段，用图标、文字区分完成、进行、等待、失败。上传只在本地简历出现。等待时允许关闭并重开，关闭不取消检测。报告保存成功后显示实际结果摘要，可打开报告。失败明确停在哪一步，保留已有结果，重新检测前展示费用。避免模拟进度、原始 JSON 和大段日志占据主视图。

## 走查与验收

用隔离样本和拦截的服务响应逐项操作选择简历、评分、手动清单、问题详情与修复、职位比对、批量应用、ATS 预览、岗位内容参考。核对窄屏、桌面、深色、长内容、减少动效、键盘、回焦、关闭重开和错误恢复。修复走查中与本页相关的问题，不改首屏布局和其他页面。记录实际覆盖、限制和待审事项。不消耗线上额度或改生产数据。

## 四个工具的任务与结果

用户确认继续重做四个工具，保留首屏入口、原有保存和计费规则。工具切换同时标明每个入口的操作结果，手机用短标题和当前任务。沿用现有 Tabs、表单、进度、抽屉和确认框，切换时保留输入。

- 职位描述比对参照 [Teal](https://www.tealhq.com/tool/resume-job-description-match) 和 [Jobscan](https://www.jobscan.co/video-resume-match-report)。先贴职位要求，立即核对关键词和出处，AI 提供额外建议。关键词覆盖不计作匹配评分。
- 批量修改参照 [Word 审阅](https://support.microsoft.com/en-us/word/accept-or-reject-tracked-changes-in-word)。先筛选，再在同一行对照原文和改写，勾选、确认后才保存。
- ATS 预览以可搜索的纯文本为主，把需要核对的字段和修正入口放在一起。明确数据来自简历表单。
- 岗位内容参考借鉴 [Resume Worded 的经历撰写示例](https://www.resumeworded.com/business-analyst-resume-examples)。从岗位和写作目标选句式，对照自己的经历填充，编辑草稿后复制。保留占位符，不代填结果或数字。
