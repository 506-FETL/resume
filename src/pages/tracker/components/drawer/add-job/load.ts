import { loadComponent } from '@/lib/loading/load-component'

const load = loadComponent(
  () => import('./index'),
  'default',
  'tracker-add-job',
)

let retried = false

export async function loadAddJob() {
  try {
    return await load()
  } catch (error) {
    // 只恢复首次模块下载失败。模块求值和表单渲染错误交给错误边界。
    if (
      retried ||
      !(error instanceof TypeError) ||
      !/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
        error.message,
      )
    )
      throw error

    retried = true

    return load()
  }
}
