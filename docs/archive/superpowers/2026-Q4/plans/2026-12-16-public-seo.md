# 公开首页 SEO 第一期

2026-12-16，用户已批准第一期。实施已完成，本地验证已通过，用户审查待进行。

1. 核对正式域名和路由，保留 www 的 301 目标。参考 [Google JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)，构建时渲染 src/home，复用生产 CSS，验证禁用脚本时的正文和启用脚本后的交互。
2. 由同一源站配置生成 [WebSite](https://developers.google.com/search/docs/appearance/site-names)、规范链接、分享卡片和[站点地图](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)。检查真实 HTML 与 XML，生成失败则停止构建。
3. Vercel 及本地预览按应用路由返回独立入口。按 [noindex 指南](https://developers.google.com/search/docs/crawling-indexing/block-indexing) 允许抓取指令。用虚构 token 和认证参数回归，深链或回调失败时禁止发布，入口及路由配置须一同回退。
4. 对生产包检查桌面与手机、历史恢复、减少动画、404 和请求边界，运行类型、架构和格式检查。记录防回归要求，发布后再验证 CDN。
5. [Resume.io](https://resume.io/) 将模板、范例和创建入口分开，[Canva](https://www.canva.com/create/resumes/) 用独立页面说明简历制作。当前只展示现有首页的真实功能。新增公开模板与岗位范例留待二期。

## 本地验收

- `pnpm build` 成功。原始 HTML 有唯一主标题、真实工作台链接和八段功能说明。分享卡片使用 1200 × 630 的真实首页截图。站点地图只含 https://www.506resume.cc/ 。隔离验证了预览环境禁止收录、自托管网址覆盖和非法路径构建失败。
- `pnpm test:smoke` 10 项通过。Chromium 覆盖 390 和 1440 像素、无脚本阅读、减少动效、切换岗位并刷新、认证错误回调、工作台与分享入口、未知页面和控制台错误。测试使用虚构分享标识，没有读取真实分享内容。
- `pnpm typecheck`、`pnpm test:architecture` 和 `pnpm format:check` 通过。Vercel 路由工具能解析重写和跳转规则。本地结果不代表生产发布或搜索收录。用户审查和发布后线上验收待进行。
