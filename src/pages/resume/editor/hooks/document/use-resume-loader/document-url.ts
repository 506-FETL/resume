// 保持具名导入，动态导入整个仓库入口会把 Repo 的循环依赖拆到不同分包。
export { parseAutomergeUrl } from '@automerge/automerge-repo/slim'
