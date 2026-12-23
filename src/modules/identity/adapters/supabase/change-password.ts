import supabase from '@/lib/transport/supabase/client'

export async function changePassword(previous: string, next: string) {
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email) return 'missing-user'

  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: previous,
  })

  if (error) return 'incorrect-password'

  const { error: updateError } = await supabase.auth.updateUser({
    password: next,
  })

  if (updateError) throw updateError

  return 'updated'
}
