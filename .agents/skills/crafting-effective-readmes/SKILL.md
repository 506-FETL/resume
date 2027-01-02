---
name: crafting-effective-readmes
description: 为 GResume 编写、重构或审查根目录 README.md 和 README.en.md。用于项目定位、开源项目对照、中英文介绍、截图与模板展示、快速开始和功能变更后的文档同步。内部模块说明、发布记录和部署手册按各自用途维护。
license: MIT
metadata:
  upstream: softaworks/agent-toolkit
  source: https://github.com/softaworks/agent-toolkit/tree/3027f20f3181758385a1bb8c022d4041dfb4de84/skills/crafting-effective-readmes
---

# 写出求职者能用上的 GResume 介绍

GResume 是面向求职者的一站式开源简历平台。首屏要让读者看出写完简历后还能做什么。把一起改稿、对外分享和按公司跟进投递连起来，让人看得出投给了谁、进展到哪一轮、接下来要做什么。找回投递稿是这条路径上的一个细节。

求职者先看到试用与模板，部署者能直达自托管指南，贡献者能找到代码和测试。用实际界面展示差异，避免笼统断言其他产品只能写简历。

## 按任务选范围

- **新写或重构**。读[产品定位](../../../PRODUCT.md)、[设计规范](../../../DESIGN.md)和[首页](../../../src/home/)，查看中英文页面与现有图片。用[开源项目对照](references/open-source-examples.md)选取结构，按[叙事方法](references/storytelling.md)确定三到五个值得展示的动作，再用[开源项目提纲](templates/oss.md)安排顺序。
- **增补或纠错**。从改动的入口追到保存或导出的结果，找到两种语言中受影响的句子、图片和链接。新能力优先放回对应的求职步骤。只改命令时保留已验证的开头和图片。
- **审查**。按[验收清单](references/quality-checklist.md)列出读者会被误导或卡住的位置、证据和最小修改建议。只要求审查时保留原文件。

## 先取证，再写作

1. 对照[防回归清单](../../../docs/product-development-guardrails.md)和相关实现，给每个关键承诺找一处用户可见的依据。确认谁操作、需不需要登录、结果存在哪里、后续编辑会不会改变它。已有材料足够时直接写。
2. 按[双语写作](references/writing-style.md)分别起草。保留同一组产品事实、限制和可点击入口。技术解释只留能帮助读者判断是否采用项目的部分。
3. 按[视觉编排](references/visual-design.md)把文案和图放在一起设计。完整改版时比较两种首屏，选定后通读全文，删去复述画面或逐步教人点按钮的句子。用独立无头浏览器在相同视口复看改动，按[验收清单](references/quality-checklist.md)检查两版成品。
