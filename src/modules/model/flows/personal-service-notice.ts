import type { AiConnection } from '../contracts/connections'

export function personalServiceNotice(
  connection: Pick<AiConnection, 'base_url'>,
  content: string,
) {
  return `${content}将发往 ${new URL(connection.base_url).host}，由服务商计费。`
}
