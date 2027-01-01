export async function getGithubStars() {
  if (import.meta.env.VITE_SELF_HOST === 'true') return

  const response = await fetch('https://api.github.com/repos/506-fetl/resume', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })

  if (!response.ok) throw new Error('无法读取公开星标数')

  const stars: unknown = (await response.json())?.stargazers_count

  if (typeof stars !== 'number' || !Number.isSafeInteger(stars) || stars < 0)
    throw new Error('星标数无效')

  return stars
}
