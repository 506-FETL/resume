# P1 架构优化实现计划

按[规格](../specs/2026-12-14-p1-architecture-design.md)顺序推进。沿用 React、Zustand、TypeScript、Vite 与 Playwright。以当前工作树为准，分步核对调用方和行为。实现和本地验证已完成，用户审查待进行。见[验收记录](../specs/2026-12-14-p1-architecture-acceptance.md)。

- [x] P1-1。检查 src/lib、src/hooks、src/store 到 src/pages 的类型和运行时导入。将 tracker 的领域契约和跨页面状态放到共享层，将历史快照和 setLeaf 移入简历模块。将 AI 工具对助手页面的依赖限制在会话接口。用 TypeScript 和 P0 确认卡、历史、ATS 用例检查。
- [x] P1-2。由 src/lib/supabase/ai/history-cache.ts、src/pages/share/store/data/option-pages.ts、求职跟进和助手画布实际用例提炼共用读取策略。对比重复请求、定向失效、错误重试和账户代次。在 tests/p1/ 留下回归。
- [x] P1-3。检查 src/pages/ 下跨页面引用和 src/components/ 下的业务依赖。按调用关系提取简历库、差异计算等共享职责。核对预览加载和首次创建编辑，不引入新的页面反向依赖。
- [x] P1-4。集中 src/main.tsx 和 src/App.tsx 的路由判定与预加载入口，将 src/lib/\*-route.ts 的页面调度放在 src/routes/。验证直接访问、跳转、岗位参数、认证回调和退出清理。
- [x] P1-5。更新 ESLint 配置、package.json、.github/workflows/ci.yml 和 tests/p1/。以反例验证边界规则，重新检查全仓依赖和生产构建。记录验收和已知限制。

```sh
pnpm typecheck
pnpm format:check
pnpm test:architecture
pnpm build
pnpm test
git diff --check
```
