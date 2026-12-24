import type {
  ConfirmDecision,
  ConfirmProposal,
  Confirmation,
} from '../contracts/confirmation'

export interface ConfirmRequest extends ConfirmProposal {
  apply(
    decision: Extract<ConfirmDecision, { kind: 'accept' }>,
  ): Promise<unknown>
}

export interface ConfirmationPort {
  decide(
    proposal: ConfirmProposal,
    signal?: AbortSignal,
  ): Promise<ConfirmDecision>
  notify?(
    id: string,
    state: Exclude<Confirmation['status'], 'pending'> | 'cancelled',
    result?: unknown,
  ): void
}

// 界面仅接收提案。写入能力保留在用例内，只有明确同意且未取消时才使用。
export async function executeConfirmation(
  { apply, ...proposal }: ConfirmRequest,
  port: ConfirmationPort | undefined,
  signal?: AbortSignal,
): Promise<unknown> {
  if (signal?.aborted) return { cancelled: true }
  if (!port)
    return { cancelled: true, message: '当前无法确认修改，请重新打开助手。' }

  const decision = await port.decide(proposal, signal)

  if (decision.kind === 'revise')
    return {
      cancelled: true,
      revisionRequested: true,
      proposalId: decision.proposalId,
      feedback: decision.feedback,
    }
  if (decision.kind !== 'accept') return { cancelled: true }
  if (signal?.aborted) {
    port.notify?.(proposal.id, 'cancelled')

    return { cancelled: true }
  }

  port.notify?.(proposal.id, 'applying')

  try {
    const result = await apply(decision)

    const failed = Boolean(
      result && typeof result === 'object' && 'error' in result,
    )

    port.notify?.(proposal.id, failed ? 'error' : 'result', result)

    return result
  } catch (error) {
    port.notify?.(proposal.id, 'error', {
      error: error instanceof Error ? error.message : '应用修改失败',
    })

    throw error
  }
}
