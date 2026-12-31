export function readCallback(url: URL) {
  const hash = new URLSearchParams(url.hash.slice(1))
  const recovery = hash.get('type') === 'recovery'

  const recoveryCallback = {
    tokenHash: recovery ? hash.get('token_hash') : null,
    implicitRecovery: recovery && !!hash.get('access_token'),
    isResetPage: url.pathname === '/reset-password',
    hasCode: url.searchParams.has('code'),
    isRecovery: recovery || url.searchParams.get('type') === 'recovery',
    hasError: ['error', 'error_code', 'error_description'].some(
      (key) => hash.has(key) || url.searchParams.has(key),
    ),
  }

  const hasAuthCallback =
    recoveryCallback.isResetPage ||
    recoveryCallback.isRecovery ||
    hash.has('access_token') ||
    recoveryCallback.hasCode ||
    recoveryCallback.hasError

  return { recoveryCallback, hasAuthCallback }
}
