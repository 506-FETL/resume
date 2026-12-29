import { backgroundFailure } from '@/lib/diagnostics'

// 直达模板时仅预热校验分包，失败由真正读取目录的请求负责处理。
export function warmCatalogValidation() {
  import('@/modules/template/adapters/source/resources/resource-schema')
    .then(({ catalogPageSchema }) => catalogPageSchema)
    .catch(backgroundFailure.script)
}
