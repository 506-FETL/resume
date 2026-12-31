import { templateAssetHashSchema } from '../contracts/identity'

// 目录预览和正文装饰共用公开桶。发布数据只提供内容哈希，不能指定外部地址。
export function templateAssetUrl(hash: string): string {
  return new URL(
    '/storage/v1/object/public/resume-template-previews/' +
      templateAssetHashSchema.parse(hash),
    import.meta.env.VITE_SUPABASE_URL,
  ).href
}
