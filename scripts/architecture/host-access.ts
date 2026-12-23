import ts from 'typescript'

const hostNames = new Set([
  'window',
  'document',
  'location',
  'localStorage',
  'sessionStorage',
  'navigator',
  'indexedDB',
  'BroadcastChannel',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'Worker',
  'globalThis',
  'global',
  'process',
  'self',
  'crypto',
])

const listeners = new Set([
  'addEventListener',
  'subscribe',
  'onAuthStateChange',
  'addListener',
  'listen',
  'on',
])

const inner = /^src\/modules\/[^/]+\/(contracts|domain|application)\//

// 仅绑定本次扫描的源码，不加载 DOM 定义。借助词法作用域区分局部 window、对象键和全局访问。
export function hostViolations(sources: Map<string, string>) {
  const options: ts.CompilerOptions = {
    noResolve: true,
    noLib: true,
    allowJs: true,
    target: ts.ScriptTarget.Latest,
    moduleDetection: ts.ModuleDetectionKind.Force,
  }

  const host = ts.createCompilerHost(options)

  host.getCurrentDirectory = () => ''
  host.getSourceFile = (file) => {
    const code = sources.get(file)

    return code === undefined
      ? undefined
      : ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
  }

  const program = ts.createProgram([...sources.keys()], options, host)
  const checker = program.getTypeChecker()
  const issues: string[] = []

  for (const [path] of sources) {
    const source = program.getSourceFile(path)

    if (!source) throw new Error(path)

    const kernel = inner.test(path)

    const report = (node: ts.Node) =>
      issues.push(
        path +
          ':' +
          (source.getLineAndCharacterOfPosition(node.getStart()).line + 1) +
          ' ' +
          node.getText().slice(0, 64),
      )

    function visit(node: ts.Node, top: boolean) {
      if (
        !path.startsWith('src/modules/resume/adapters/') &&
        (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) &&
        /\b(?:resume_config(?:_versions)?|automerge_documents)\s*[!(]/.test(
          node.text,
        )
      )
        report(node)

      if (ts.isCallExpression(node)) {
        // 严格限制简历表的直接入口，读、写与保存查询对象后再调用均受保护。
        const table = node.arguments[0]
        const query = node.expression

        if (
          !path.startsWith('src/modules/resume/adapters/') &&
          table &&
          ts.isStringLiteralLike(table) &&
          [
            'resume_config',
            'resume_config_versions',
            'automerge_documents',
          ].includes(table.text) &&
          ((ts.isPropertyAccessExpression(query) &&
            query.name.text === 'from') ||
            (ts.isElementAccessExpression(query) &&
              ts.isStringLiteralLike(query.argumentExpression) &&
              query.argumentExpression.text === 'from'))
        )
          report(query)

        const callee = node.expression

        const method = ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : ts.isIdentifier(callee)
            ? callee.text
            : ''

        if (top && listeners.has(method)) report(callee)
        if (
          kernel &&
          (callee.getText() === 'Date.now' ||
            callee.getText() === 'Math.random')
        )
          report(callee)
        if (
          (callee.kind === ts.SyntaxKind.ImportKeyword ||
            method === 'require') &&
          (!node.arguments[0] || !ts.isStringLiteralLike(node.arguments[0]))
        )
          report(node)
        if (callee.getText() === 'import.meta.glob') report(node)
      }
      if (
        kernel &&
        ts.isNewExpression(node) &&
        node.expression.getText() === 'Date' &&
        !node.arguments?.length
      )
        report(node)
      if (kernel && ts.isIdentifier(node) && hostNames.has(node.text)) {
        const parent = node.parent

        const property =
          (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
          ((ts.isPropertyAssignment(parent) ||
            ts.isPropertySignature(parent) ||
            ts.isMethodDeclaration(parent) ||
            ts.isPropertyDeclaration(parent)) &&
            parent.name === node) ||
          (ts.isBindingElement(parent) && parent.propertyName === node)

        const symbol = ts.isShorthandPropertyAssignment(parent)
          ? checker.getShorthandAssignmentValueSymbol(parent)
          : checker.getSymbolAtLocation(node)

        if (!property && !symbol) report(node)
      }

      const nested =
        ts.isFunctionLike(node) &&
        !(ts.isCallExpression(node.parent) && node.parent.expression === node)

      ts.forEachChild(node, (child) => visit(child, top && !nested))
    }

    visit(source, true)
  }

  return issues
}
