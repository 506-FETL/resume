import supabase from './client'

export async function readSessionUser() {
  const { data, error } = await supabase.auth.getSession()

  if (error) return null

  return data.session?.user ?? null
}

type ReadSession = () => Promise<{ id: string } | null>

// 适配器只需要本次请求的归属。用户资料和令牌不跨越此边界，也不缓存身份。
export function bindSessionOwner(read: ReadSession) {
  return async function readSessionOwner() {
    const actor = await read()

    return actor ? { id: actor.id } : null
  }
}

export const readSessionOwner = bindSessionOwner(readSessionUser)
