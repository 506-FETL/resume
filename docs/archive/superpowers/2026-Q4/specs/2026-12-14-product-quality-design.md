# GResume 产品体验与工程质量

本期按前期评审整理的 13 组界面对照、17 条文案清单及 P2 七项开展。沿用工作台的中性色、纸面、文件夹标志和已确定的公开首页。按访问状态组织内容。真正没有记录、筛选无结果、首次读取、部分失败、无权限分别处理。所有真实操作都保留可达路径，保存位置、同步、分享对象、AI 输入、删除与覆盖后果不能靠悬浮提示说明。

## 产品路径

1. 工作台和简历库按空库、最近简历和多页处理。首次可直接导入、从示例开始或选真正空白稿。已有目标岗位保留上下文。手机导入优先选文件。需在线辅助识别时明确说明并允许仅本机处理。
2. 编辑器优先显示姓名、电话和邮箱。栏目选择以文字表达，显隐和顺序集中在管理栏目。保存反馈只出现一次。检查、预览、排版和导出在窄屏可达。导出先选格式，PDF 默认，仅遇到有意义的检查结果才突出。历史备份、删除和分享范围仍可核对。
3. 职位和公司支持搜索与明确新建，既有同名记录保持独立。首次进入求职、分享和历史，先解决各自的前提。按操作结果命名，区分动态链接、固定版本和保存记录。
4. 简历优化先选稿再出报告。批量应用明确会修改正文，岗位预设不冒充行业数据。空对话突出输入和添加资料，画布随目标展开。偏好和用户导航减少重复说明。
5. 工程部分采用 Vitest、现有 React 与浏览器工具和独立数据库校验。以基线量化加载边界，定向收窄读取与渲染，清理告警，修复自托管说明和 CI。异常和时长仅记录必要的事件类型、结果和耗时，避免收集简历、聊天、文件、账户等内容。

## 组件来源

采用已有开源组件及其在库封装。已对照 [shadcn Item](https://ui.shadcn.com/docs/components/radix/item)、[Empty](https://ui.shadcn.com/docs/components/radix/empty)、[Combobox](https://ui.shadcn.com/docs/components/base/combobox)、[Base UI](https://base-ui.com/react/components/combobox)、[Animate UI Tabs](https://animate-ui.com/docs/primitives/animate/tabs)、[Motion](https://motion.dev/docs/react-animate-presence)。不再引入平行的基础组件库。业务组合沿用 shadcn、Radix、Base UI、Motion 和现有过渡，减少动效时去掉位移，保留状态反馈。
