import supabase from './client'

export async function readSessionUser() {
  const { data, error } = await supabase.auth.getSession()

  if (error) return null

  return data.session?.user ?? null
}
