# 搜索收录与效果监测

从与正式部署一致的版本运行 `pnpm build`。检查的根网址来自 `SEO_SITE_URL`，默认是 `https://www.506resume.cc/`。公开网址以构建生成的 `dist/sitemap.xml` 为准。所有命令只读，不提交网址，也不安装访客追踪脚本。

| 想查什么             | 本机命令                                             | 数据来源                     |
| -------------------- | ---------------------------------------------------- | ---------------------------- |
| 构建能否上线         | `pnpm seo:check --local`                             | 本地生产包                   |
| 线上能否抓取         | `pnpm seo:check`                                     | 真实 HTTP 响应，失败返回非零 |
| 保存线上技术巡检结果 | `pnpm seo:report`                                    | 正式站，无需账号             |
| 预览报告版式         | `pnpm seo:report --demo`                             | 模拟数据，离线               |
| 查 Google 收录与效果 | `pnpm seo:report --google`                           | 只读 API 及正式站            |
| 离线查看效果         | `pnpm seo:report --csv 本期目录 --previous 上期目录` | 两份解压后的 Google CSV      |

报告保存在项目外的 `~/.local/share/gresume/search-reports/站点主机名/`，每次新建带 UTC 时间的 HTML。用浏览器直接打开终端输出的文件。技术巡检或 API 请求失败时仍保留已经拿到的结果，命令返回非零。报告只使用内联样式，不加载外部资源。明细可能包含用户搜索词，原始导出和真实报告都不要放入仓库、站点目录或公开 CI 日志。

## 发布与收录

发布前先跑 `pnpm seo:check --local`。巡检会从首页的静态链接出发，检查两个工具能否直达、所有公开页能否在两次点击内到达。发布后用相同构建对照正式站。地图差异会列出缺少、重复和清单外的数量，只展示已知缺失路径的前 3 项。遇到版本差异，先核对部署和地图，不能把尚未发布的页面记为搜索引擎已排除。

1. 确认正式站首页的 canonical 和实际使用的协议、域名一致。运行 `pnpm seo:report`。如果站点地图返回 HTML、多个网址返回相同首页，先核对发布版本和静态路由，确认未知网址返回 404。查看[自托管配置](self-hosting.md#搜索验证与监控)。
2. 在 [Google Search Console](https://support.google.com/webmasters/answer/9008080?hl=zh-Hans) 验证域名资源或正式站 URL 前缀。验证通过且技术巡检通过后，由有权限的站点负责人提交 `https://www.506resume.cc/sitemap.xml`。自托管请替换域名。只提交包含公开规范网址的地图，不提交编辑器、分享页或带查询参数的地址。
3. 核对地图处理时间和错误。用 URL 检查查看首页、模板、范例与工具的收录结论、最后抓取时间和 Google 选择的规范网址。API 展示 Google 已知版本，排查刚修好的页面时还需在平台执行实时测试。地图提交和请求抓取均不保证收录。参考 [Google 地图指南](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)、[请求重新抓取](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)、[URL 检查](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)。
4. 在 [Bing Webmaster Tools](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b) 验证站点，提交同一份地图。用 [URL 检查](https://www.bing.com/webmasters/help/url-inspection-55a30305) 确认代表页，再到 [搜索表现](https://www.bing.com/webmasters/help/search-performance-c680da36) 按网页与关键词复核。
5. 在[百度搜索资源平台](https://ziyuan.baidu.com/linksubmit/index)验证站点，查看当前账号“普通收录”可用的提交方式。有 Sitemap 入口时使用地图，否则按平台要求选择新增公开网址。分别查看“抓取诊断”“索引量”“流量与关键词”。百度和 Bing 的数据留在各自平台复核，避免混算排名或把不同平台的索引量相加。

## Google 只读访问

使用对目标资源有访问权限的账号，按[官方 OAuth 授权流程](https://developers.google.com/webmaster-tools/v1/how-tos/authorizing)启用 Search Console API，仅请求 `https://www.googleapis.com/auth/webmasters.readonly`。用已有 OAuth 客户端取得短期访问令牌。在本机 zsh 子进程中隐藏输入，避免将凭据写入历史、构建配置或文件。不要把令牌发到聊天中。

```zsh
(
  export GSC_PROPERTY='sc-domain:506resume.cc'
  read -rs 'GSC_ACCESS_TOKEN?临时只读访问令牌 '
  export GSC_ACCESS_TOKEN
  echo
  pnpm seo:report --google
)
```

URL 前缀资源可以省略 GSC_PROPERTY，默认使用含结尾斜杠的站点根网址。域名资源必须覆盖正式主机。401 时更新临时令牌，403 时核对资源、API 开通和只读授权，429 时等配额恢复。单个页面检查失败会显示未知或失败，不会归为排除。

`--google` 先核对正式站地图。地图无法读取、命名空间不正确或网址集合与本地不一致时，只向 Google 查询地图处理记录，跳过效果和逐页检查。报告保留上次提交、下载的完整时间和时区，未返回的计数保持未知。若下载早于本次提交，先等新记录。提交数、发现数与收录数分别核对。见 [Google 地图字段说明](https://developers.google.com/webmaster-tools/v1/sitemaps)。

站点地图报告显示“无法抓取”时，先核对报告中的完整地址、上次读取和错误详情，再在网址检查中对地图执行“测试实际网址”。记录网页抓取结论及测试时间。即使实时抓取成功，也要等地图报告确认处理结果。若持续失败，按失败时段核对托管端的响应状态、跳转和访问限制。见 [Google 站点地图报告说明](https://support.google.com/webmasters/answer/7451001?hl=zh-Hans)。

逐页检查按栏目汇总。只有平台明确表示网址未知且没有上次抓取时间时，才单列“尚未识别”。检查失败、缺失或不确定的记录归入“未确认”。报告目录中的 `observed-crawls.json` 只保存公开网址和本机历次采集到的最早抓取时间。平台提供的是[最近抓取时间](https://developers.google.com/webmaster-tools/v1/urlInspection.index/UrlInspectionResult)，无法据此还原首次访问。日期按 UTC 展示。CSV 和演示模式都不会写入这份记录。

效果查询按公开网址精确过滤，分别请求网页搜索总数、网页、搜索词、网页与搜索词组合、设备和国家或地区。每期的搜索词和组合各取最多 1000 条。以太平洋时间首个未完成日期的前一天为截止日，缺少该日期时保守回退三天。只取 `final` 数据，比较连续两个 28 天周期。统计按网页聚合，可能与按资源聚合的控制台图表不同。参考 [Search Analytics 参数](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)和[数据可用性](https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data)。

## CSV 导入与复盘

在 Google 搜索效果报告中选择网页搜索和每日粒度，打开点击、曝光、点击率和平均排名。选择已经完成的连续 28 天，导出 CSV 并解压。比较时用相同筛选条件另导出紧邻的前 28 天。每期使用单独目录，保留日期、网页和查询三张表，支持简体中文及英文列名。只有一期时省略 `--previous`，不推算环比。CSV 不提供收录结论。

可选保留设备、国家或地区两张表。只有真实的联合明细才能把搜索词对应到落地页。若另有同一周期和筛选范围的联合表，放入该期目录，前两列为网页和查询，顺序可交换。同一网页和查询的组合只出现一次。以下数据仅为格式示例。

```csv
Page,Query,Clicks,Impressions,Position
https://www.506resume.cc/resume-templates,简历模板怎么选,2,80,9.5
```

总览根据每日数据重新计算点击率与曝光加权排名。网页明细只列公开清单内的网址，搜索词和总览沿用导出范围。请先确认站点、日期和筛选条件。平台可能省略匿名词或长尾记录，导出的日排名可能已四舍五入，不能直接把搜索词表相加作为总数。详见 [Google 效果报告说明](https://support.google.com/webmasters/answer/7576553?hl=zh-Hans)。

复盘时先看“搜索词与落地页”。报告按曝光量列出平均排名 4 至 20 的非品牌组合，只在两期都有同词同页记录时显示差值。这个范围用于挑选要复核的页面。其他组合可以展开查看。品牌词按 GResume 和 506resume 的常见大小写、空格和连字符写法识别。品牌占比只代表可见搜索词。设备和地区表为各自的整体分布，不能据此判断某个词在哪类设备上掉了排名。

## 巡检与复查节奏

- 每次发布后，确认主分支与生产版本一致，在 GitHub Actions 的“正式站搜索巡检”手动运行。需要每日检查时配置公开仓库变量 `SEO_MONITOR_ENABLED=true`，计划时间为北京时间 03:17。自托管站点同时配置 `SEO_SITE_URL`。按需同步已公开的站长验证标签变量。工作流不接收 Google 访问令牌，不上传报告。检查失败可从 Actions 运行记录定位问题。
- 每周在本机生成报告。先处理抓取异常、错误规范网址和非预期排除，再查看有曝光但点击下降的页面。结合对应搜索词检查页面标题和摘要，留意设备、地区和季节变化。记录改动日期，用后续完整周期复核。没有返回记录的词或页面保持未知。
