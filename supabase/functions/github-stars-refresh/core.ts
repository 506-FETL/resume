export const APP_GITHUB_REPOSITORY_KEY = '506-fetl/resume'

export type GithubRefreshErrorCode =
  | 'github_rate_limited'
  | 'github_upstream_error'
  | 'github_unexpected_status'
  | 'github_timeout'
  | 'github_invalid_response'

export async function readGithubUpdate(response: Response) {
  const { status } = response

  if (status === 304) return { status: 'not_modified' } as const
  if (status !== 200) {
    const error =
      status === 403 || status === 429
        ? 'github_rate_limited'
        : status >= 500
          ? 'github_upstream_error'
          : 'github_unexpected_status'

    return { error, status: 503 } as const
  }

  const payload = await response.json().catch(() => null)
  const stars = payload?.stargazers_count

  if (typeof stars !== 'number' || !Number.isSafeInteger(stars) || stars < 0)
    return { error: 'github_invalid_response', status: 502 } as const

  const tag = response.headers.get('etag')?.trim()

  return {
    status: 'updated',
    stars,
    etag: tag && tag.length <= 256 ? tag : null,
  } as const
}
