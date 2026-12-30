import { strict as assert } from 'node:assert'
import { readGithubUpdate } from '../core.ts'

Deno.test('星标只有有效数字才更新，304 沿用上次的数字', async () => {
  assert.deepEqual(
    await readGithubUpdate(new Response(null, { status: 304 })),
    { status: 'not_modified' },
  )

  const valid = Response.json(
    { stargazers_count: 0 },
    { headers: { etag: '"current"' } },
  )

  assert.deepEqual(await readGithubUpdate(valid), {
    status: 'updated',
    stars: 0,
    etag: '"current"',
  })

  for (const count of [-1, 1.5, '10', null]) {
    assert.equal(
      (await readGithubUpdate(Response.json({ stargazers_count: count })))
        .error,
      'github_invalid_response',
    )
  }
})

Deno.test('上游限流和错误不改写星标', async () => {
  for (const [status, code] of [
    [429, 'github_rate_limited'],
    [503, 'github_upstream_error'],
    [404, 'github_unexpected_status'],
  ] as const) {
    assert.deepEqual(await readGithubUpdate(new Response(null, { status })), {
      error: code,
      status: 503,
    })
  }
})
