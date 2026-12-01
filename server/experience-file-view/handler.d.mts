import type { IncomingMessage, ServerResponse } from 'node:http'

export function handleExperienceFileView(
  request: IncomingMessage,
  response: ServerResponse,
  env: Record<string, string | undefined>,
): Promise<void>
