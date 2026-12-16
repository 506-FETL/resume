# 职业档案的月份分组与资料浏览

2026-12-16。实施已完成，隔离验证通过，待用户审查。

## 页面取舍

同一批上传的登记表经常都是 DOCX。画廊把相同的图标放大后，真正用于辨认的文件名却在手机上折行。新版默认按行显示，桌面左侧显示月份，右侧对齐名称、类型和更新时间。手机把月份放在每组上方。喜欢并排浏览时可以切到横向小卡片，保留勾选。

| 参考                                                                                                                                                                                            | 在 GResume 中的处理                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [Apple 备忘录](https://support.apple.com/guide/notes/view-your-notes-apd8b73d28be/mac) 与 [Finder](https://support.apple.com/guide/mac-help/organize-your-files-in-the-finder-mchle9f0a1b2/mac) | 按本地更新时间标记年月，沿用项目的文件夹造型。月份仅作标题，不移动文件，不新增目录。                                     |
| [Linear 的界面调整](https://linear.app/now/behind-the-latest-design-refresh) 与[分组设置](https://linear.app/docs/display-options)                                                              | 同月条目用浅分隔线，月份标题随滚动保持可见。文件名突出，后缀和时间减淡。                                                 |
| [Google Drive](https://support.google.com/drive/answer/2424384?hl=en) 与 [Dropbox](https://help.dropbox.com/organize/sort-files)                                                                | 搜索和分类放在一起，显示方式放在右侧。文件只有格式标识，文字显示已有摘录。                                               |
| [Carbon 的批量操作](https://v10.carbondesignsystem.com/components/data-table/usage/)                                                                                                            | 批量选择时显示已选数量和全选本页，行尾删除入口切换到复选框。                                                             |
| [Carbon 的动效编排](https://www.carbondesignsystem.com/building-blocks/foundations/motion/choreography) 与 [Emil Kowalski 的交互动效示例](https://emilkowal.ski/ui/7-practical-animation-tips)  | 新条目淡入时最多上移 4px，同组相邻项间隔 16ms，延迟封顶 80ms。切换视图不重播已看过的条目入场。减少动效时关闭位移和错峰。 |

## 验证范围

- 使用真实页面和隔离数据。列表仍按服务端的每页 10 条取数，月份可以跨页，筛选数量使用服务端总数。浏览和切换视图未请求资料正文或原件。
- Chromium 和 WebKit 各通过 3 项职业档案场景。覆盖 320–2560px、跨年、跨页勾选、键盘筛选、页外搜索、长标题和摘录、深色与减少动效、回焦及空库入口。Chromium 另检查两轮删除确认和退出中重开，全部取消。
- 首轮手机检查发现长摘录撑宽了月份列。改为允许列宽缩小，在两种视图中检查滚动容器和条目都没有水平溢出。
- 仓库检查通过，含 150 项单元测试和生产构建。未操作真实资料，未发布。
