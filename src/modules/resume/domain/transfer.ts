// 明确没有完成插入，与已发送但回执未知分开处理。
export class TransferRejected extends Error {}

export class TransferConflict extends Error {
  readonly reason: 'missing' | 'content'

  constructor(reason: 'missing' | 'content' = 'content') {
    super(
      reason === 'missing'
        ? '未找到云端简历，已保留本地简历，请核对'
        : '本地与已同步的云端内容不同，已保留本地简历。请核对两份内容后再处理。',
    )

    this.reason = reason
  }
}
