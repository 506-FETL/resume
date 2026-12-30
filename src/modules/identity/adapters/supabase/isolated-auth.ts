import { createClient } from '@supabase/supabase-js'

// 敏感资料修改只能用发起操作时确认过的会话，不订阅其他窗口，也不覆盖应用的登录状态。
export function isolatedAuth(purpose: 'password' | 'email' | 'recovery') {
  return createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: `profile-${purpose}-submit`,
      },
    },
  ).auth
}
