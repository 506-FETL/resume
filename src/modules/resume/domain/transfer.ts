// 目标确实存在，但云端内容与本次上传不一致。两份都保留，交给用户核对。
export class TransferConflict extends Error {
  constructor() {
    super(
      '本地与已同步的云端内容不同，已保留本地简历。请核对两份内容后再处理。',
    )
  }
}
