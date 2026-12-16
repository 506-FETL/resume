# GResume 公开内容页重构

## 用户从搜索结果进来要做的事

四张截图里，页头只标出三个栏目，模板目录把可以选的模板放在长篇示意之后，岗位列表反复问问题，详情批注离项目太远。只改配色会保留这些问题。沿用首页手绘纸张、蓝墨色和文件夹黄，目录、简历、文章和工具各用自己的布局。正文保留清晰的中文印刷体。首页已验收的封面和工作台不重做，公开内容 49 页全部覆盖。

- [Resume.io](https://resume.io/resume-templates) 的按样式浏览和 [Jobscan](https://www.jobscan.co/resume-examples) 的模板选用入口。读者先看十套真实预览，按版式缩小范围，在详情看整页、填写建议并打开指定模板。把三套示意压缩为可对照的局部排版。
- [Kickresume](https://www.kickresume.com/en/help-center/resume-samples/) 按职业查找，[超级简历](https://www.wondercv.com/) 支持搜索。岗位目录可搜岗位、技能或项目，分组快速定位。用项目和真实摘句取代 23 次同句式问答。桌面浏览行时预览同步变更，手机直接读要点。空结果能清空重试。
- [BeamJobs](https://www.beamjobs.com/resumes/software-engineer-resume-examples) 将具体材料和点评连起来。每份简历先给读者看可核实的改写，原句、项目证据和修改理由相邻。按岗位选用不同纸张布局和批注，重写泛泛的摘要。保留完整可选中文字、模板和指南。标题已表明是简历范例，正文不再重复标注。
- 写作指南按求职阶段查找，文章采用适合阅读的行宽、篇内导航和各自的实例，如量化计算、版本对比、投递记录。AI 优化直接演示逐句修改，两项工具保留本地处理和无脚本示例。
- 桌面和手机重排页头导航、当前位置、操作和页尾。动效跟随放入纸页、翻看预览、标注原句、聚焦输入等动作。限制位移，尊重系统减少动效。拒绝自动轮播和滚动劫持。

## 数据与交付

保留 50 个 URL、静态正文、标题、规范地址、结构化面包屑、站点地图和既有隐私边界。采用静态 HTML 加 CSS，只有目录需要的增强交互加载轻量本地脚本，禁用脚本可浏览全部内容。筛选不产生可索引地址。真实 WebP 预留比例，首屏以外懒加载。预览图失败仍能读到模板名、适用建议和链接。使用已有纸张预览、原创矢量图形和现有动效参数，无第三方代码依赖或埋点。

依据 [Google 实用内容指南](https://developers.google.com/search/docs/fundamentals/creating-helpful-content?hl=zh-cn)、[网页体验](https://developers.google.com/search/docs/appearance/page-experience?hl=zh-cn)核对首屏能否解决来意、主要内容能否直接访问。实测 320 至 1640 像素、键盘、触屏、慢图片、减少动效、无脚本、首屏 CLS、工具隐私、全部内链和模板选用。正式排名仅能在发布并取得 Search Console 数据后判断。

只在现有 SEO 工作树本地开发与验证，不提交、发布或操作站长平台。

## 逐项对照

- 在 [Enhancv](https://enhancv.com/resume-templates/) 切换双栏，滚动后筛选仍在顶部，悬停露出操作。GResume 保留十套模板真正用得到的版式选项，目录内吸顶，离开图册即收起，触屏直接点纸面。详情页按 [FlowCV](https://flowcv.com/resume-templates) 的选用路径进入指定模板。
- [Kickresume](https://www.kickresume.com/en/help-center/resume-samples/) 的搜索与行业筛选、[Linear](https://linear.app/docs/custom-views) 的列表预览，分别用于找岗位和连续比较项目。文件夹里放简历原句，键盘可以不离开列表逐份读。
- [BeamJobs](https://www.beamjobs.com/resumes/software-engineer-resume-examples) 解释具体范例的写法，[Grammarly](https://support.grammarly.com/hc/en-us/articles/115000091411-Grammarly-agent-user-guide) 将原文标记与建议对应。每份简历用两处可操作标注区分修改依据和面试时可核实的材料，便签能回到对应句子。
- 参考 [CyberAgent 的列表到文章转场](https://developer.chrome.com/blog/view-transitions-case-studies)和 [IBM Carbon 动效原则](https://carbondesignsystem.com/elements/motion/overview/)。模板缩略图过渡到同一张大图，检索、批注只在反馈处短暂变化。[跨文档转场](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document)仅增强原生导航，减少动效或不支持时直接跳转。首页纸张、铅笔和文件夹用本站已有图形。

## 公开内容的写法

- 写作指南参考超级简历的[项目经历](https://www.wondercv.com/blog/cb9ktapj.html)和[大学生实习简历](https://www.wondercv.com/blog/lf9u418y.html)。从求职者拿不准的地方写起，结合不同岗位或经历给出简历原句。例子跟着问题走，结尾不重复整篇建议。
- 岗位点评参考 [BeamJobs 的工程师范例](https://www.beamjobs.com/resumes/software-engineer-resume-examples)。指出这份简历哪里写得好，结合项目中的一句话说明原因。简历正文使用求职者的书面表达，面试题直接问项目细节。
- 模板参照 [FlowCV 的分类目录](https://flowcv.com/resume-templates)。简短介绍版式和适用人群，保留模板库中的正式名称和真实预览。修改工具中的对话、例句和检查反馈时，核对分工、数字和输入去向。

## 进度

- 实现已完成，首页之外的 49 页已在本地工作树更新。
- 本地验证已完成，见[实施与验收记录](../plans/2026-12-16-public-guides-redesign.md)。
- 用户于 12 月 17 日完成审查。
