export class CommentScopeChangedError extends Error {
  constructor() {
    super('评论来源已切换，请在当前版本重新操作')
    this.name = 'CommentScopeChangedError'
  }
}
