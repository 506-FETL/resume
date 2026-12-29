# 简历库生产包对照

[测量脚本](measure.ts)对比两个本地构建的首次打开、备份下载与 JSON 还原。每轮复用相同的合成稿件。脚本不读取个人浏览器资料或业务数据库。模板和仓库星标由测试响应提供，其他外部请求均拦截。

## 运行

使用 Node.js 24、pnpm 10.33.3 和项目锁文件。已有两份带 `.vite/manifest.json` 的生产包时，直接给最后一条命令传入两个目录即可。要从干净检出复现第一阶段，在仓库根目录执行以下命令。基线来自 `57a4be85`，候选版本为当前工作目录。

```sh
export VITE_SUPABASE_URL=https://p0.invalid
export VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_p0
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec playwright install chromium
baseline=$(mktemp -d)
git archive 57a4be85 | tar -x -C "$baseline"
(cd "$baseline" && pnpm install --frozen-lockfile --ignore-scripts && pnpm build)
pnpm build
mkdir -p tests/.cache
node tests/smoke/library/measure.ts "$baseline/dist" dist --full > tests/.cache/library-pairs.jsonl
```

保持本机 4198 和 4199 端口空闲。测试启动两台本机 Vite 预览服务与一个无头 Chromium。每次测量用新上下文，通过 CDP 禁用缓存并记录请求，同时禁用 Service Worker。不要与其他构建或回归并行计时。测量前后会比对两份构建清单的摘要。脚本退出后两台服务与测试浏览器均关闭。

省略 `--full` 可快验 7 对样本，包括三个宽度的下载和还原，以及桌面旧稿下载。完整测量共 65 对，每对先后测两个版本，轮流交换顺序。

| 分组                 | 样本                                                                       |
| -------------------- | -------------------------------------------------------------------------- |
| `download`、`legacy` | 1440、767、768 像素各 7 对完整稿，1440 像素另有 3 对缺模板和外观的旧稿     |
| `confirm`、`menu`    | 在 768 像素分别追加 12、8 对，从候选包开始                                 |
| `desktop`            | 1440 像素追加 12 对，先测候选包，复核桌面首次下载耗时                      |
| `restore`            | 1440 像素 7 对，767、768 像素各 1 对。向空库导入同宽度完整稿下载的原始字节 |

## 核对结果

标准错误显示进度，标准输出每行一对 JSON。仅当退出码为零且样本齐全时汇总。保留 `first` 所记的先测版本、Chromium 版本和两份清单的 SHA-256。结果不记录简历正文、账号、完整 URL 或查询参数。

- `before` 和 `after` 各有一组数据。两次下载和两个版本必须字节一致。还原后核对唯一的新本地 ID、姓名、模板以及零识别上传。原稿与另一份简历同名。
- `elapsed` 单位为毫秒。下载从点击备份按钮或菜单项到 Playwright 收到下载事件后首次读时钟，不含展开菜单和落盘。数组依次为首次、再次下载。导入从正式页面打开创建弹窗，只记录选中文件到请求跳转编辑器的时间。
- `stats.ready` 是首张目标卡片有高度且含可用按钮的首帧。用 `lcp`、`lcpTag` 单独看最大内容绘制。菜单下 `focuses[i] - clicks[i]` 为点击至回焦，`anchors[i] - focuses[i]` 为回焦至触发下载链接。只计焦点确实回到菜单按钮的样本。按原始精度逐对比较，差为零单列。
- `stats.ops` 中 `step` 为 0、1、2 时分别对应操作前、首次和再次操作。仅记录简历表的 `add`、`put`、`get` 和 `getAll` 调用及是否命中目标。旧稿首次补全多一次读取和写入。还原从写入到跳转前只新增一次并按新 ID 读回一次。
- `requests` 按顺序列出阶段、方法和脚本文件名或已知接口名。其余资源归入 `other`。`scripts` 按阶段累加请求数及构建文件字节数，缺省阶段为零。仅在首次下载或选中文件后才能请求备份脚本。`stats.chunkMs` 为该脚本在浏览器资源时序中的耗时。文件字节数不能替代公网传输量。
