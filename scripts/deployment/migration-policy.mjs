import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'libpg-query'

await pg.loadModule()

const names = (parts) => parts.map((part) => part.String.sval)
const table = (ref) => JSON.stringify([ref.schemaname, ref.relname])

// PostgreSQL 按输入参数类型区分重载。参数名、OUT 列和类型长度不参与匹配。
function signature(name, types) {
  return JSON.stringify([
    names(name),
    types.map((type) => [names(type.names), !!type.arrayBounds]),
  ])
}

function allowedGrant(grant, { functions, tables, columns }) {
  if (grant.targtype !== 'ACL_TARGET_OBJECT' || grant.grant_option) return false

  const { is_grant: granting, privileges } = grant

  if (
    granting &&
    !grant.grantees.every(({ RoleSpec }) =>
      ['authenticated', 'service_role'].includes(RoleSpec.rolename),
    )
  )
    return false

  return grant.objects.every(({ ObjectWithArgs: fn, RangeVar: ref }) => {
    if (grant.objtype === 'OBJECT_FUNCTION') {
      const args = (fn.objargs ?? []).map(({ TypeName }) => TypeName)

      return (
        !fn.args_unspecified &&
        functions.has(signature(fn.objname, args)) &&
        (!granting ||
          privileges?.every(
            ({ AccessPriv }) => AccessPriv.priv_name === 'execute',
          ))
      )
    }

    if (grant.objtype !== 'OBJECT_TABLE' || !ref.schemaname) return false

    const key = table(ref)

    if (!granting) return tables.has(key)

    return privileges?.every(({ AccessPriv: { priv_name, cols } }) =>
      tables.get(key)
        ? ['select', 'insert', 'update', 'delete'].includes(priv_name)
        : priv_name === 'select' &&
          cols &&
          names(cols).every((col) => columns.get(key)?.has(col)),
    )
  })
}

function additive(stmt, created) {
  const { functions, tables, columns } = created

  const {
    CreateFunctionStmt: fn,
    CreateStmt: relation,
    AlterTableStmt: alter,
    GrantStmt: grant,
  } = stmt

  if (fn) {
    if (!fn.replace && !fn.is_procedure && fn.funcname.length === 2) {
      const inputs = (fn.parameters ?? [])
        .map((p) => p.FunctionParameter)
        .filter((p) => !['FUNC_PARAM_OUT', 'FUNC_PARAM_TABLE'].includes(p.mode))

      functions.add(
        signature(
          fn.funcname,
          inputs.map((p) => p.argType),
        ),
      )
    }

    return true
  }

  if (relation) {
    if (!relation.if_not_exists && relation.relation.schemaname)
      tables.set(table(relation.relation), false)

    return true
  }

  if (alter) {
    const key = table(alter.relation)

    for (const { AlterTableCmd: cmd } of alter.cmds) {
      if (cmd.subtype === 'AT_EnableRowSecurity') {
        if (tables.has(key)) tables.set(key, true)
      } else if (cmd.subtype === 'AT_AddColumn') {
        if (!cmd.missing_ok && !alter.missing_ok && !tables.has(key)) {
          if (!columns.has(key)) columns.set(key, new Set())

          columns.get(key).add(cmd.def.ColumnDef.colname)
        }
      } else if (
        ![
          'AT_AddConstraint',
          'AT_ValidateConstraint',
          'AT_ForceRowSecurity',
        ].includes(cmd.subtype)
      )
        return false
    }

    return true
  }

  if (grant) return allowedGrant(grant, created)
  if (stmt.TransactionStmt)
    return [
      'TRANS_STMT_BEGIN',
      'TRANS_STMT_START',
      'TRANS_STMT_COMMIT',
    ].includes(stmt.TransactionStmt.kind)

  const query = stmt.InsertStmt ?? stmt.SelectStmt

  if (query) {
    const ctes = query.withClause?.ctes ?? []

    return (
      query.onConflictClause?.action !== 'ONCONFLICT_UPDATE' &&
      ctes.every(({ CommonTableExpr }) =>
        additive(CommonTableExpr.ctequery, created),
      )
    )
  }

  return !!(
    stmt.IndexStmt ||
    stmt.CreateTrigStmt ||
    stmt.CreatePolicyStmt ||
    stmt.CreateExtensionStmt ||
    stmt.ViewStmt ||
    stmt.CommentStmt ||
    stmt.CreateEnumStmt ||
    stmt.CreateSeqStmt ||
    (stmt.CreateSchemaStmt && !stmt.CreateSchemaStmt.schemaElts)
  )
}

function statements(sql, file) {
  let stmts

  try {
    stmts = pg.parseSync(sql).stmts
  } catch {
    throw new Error(file + ' 无法解析迁移，请检查 PostgreSQL 17 语法')
  }

  return stmts.map(({ stmt }) => stmt)
}

export function checkMigration(sql, file = 'SQL') {
  const created = {
    functions: new Set(),
    tables: new Map(),
    columns: new Map(),
  }

  for (const stmt of statements(sql, file))
    assert(
      additive(stmt, created),
      file +
        ' 的 ' +
        Object.keys(stmt)[0] +
        ' 超出增量发布范围，须在独立维护窗口处理',
    )
}

// 独立演练可以执行声明过的维护事务。普通增量检查始终拒绝收权、删除等语句。
export function inspectPending(files) {
  const maintenance = []
  const hash = createHash('sha256')

  for (const file of files) {
    const sql = readFileSync('supabase/migrations/' + file, 'utf8')

    hash.update(file).update('\0').update(sql).update('\0')

    if (!/^begin;\r?\n-- release: maintenance\r?\n/i.test(sql)) {
      checkMigration(sql, file)
      continue
    }

    const stmts = statements(sql, file)

    assert(
      stmts[0]?.TransactionStmt?.kind === 'TRANS_STMT_BEGIN' &&
        stmts.at(-1)?.TransactionStmt?.kind === 'TRANS_STMT_COMMIT' &&
        stmts.slice(1, -1).every((stmt) => !stmt.TransactionStmt),
      file + ' 必须是单个完整的维护事务',
    )

    maintenance.push(file)
  }

  return { maintenance, digest: hash.digest('hex') }
}

export function releaseApproval(
  files,
  edge = { retired: [], remove: [], authChanges: [], observed: [] },
) {
  const { maintenance, digest } = inspectPending(files)

  // 已由上次发布完成的退役或鉴权切换不再构成新的破坏性操作。
  // 仍存在的旧函数和实际鉴权差异必须继续获得精确审批。
  const edgeMaintenance =
    edge.remove.length > 0 ||
    edge.authChanges.some(
      ({ slug, to }) =>
        edge.observed.find((fn) => fn.slug === slug)?.verify_jwt !== to,
    )

  return {
    maintenance,
    required: maintenance.length > 0 || edgeMaintenance,
    digest: edgeMaintenance
      ? createHash('sha256')
          .update(
            JSON.stringify({
              migrationDigest: digest,
              retired: edge.retired,
              authChanges: edge.authChanges,
              observed: edge.observed,
            }),
          )
          .digest('hex')
      : digest,
  }
}

export function checkPending(files, sha, approval, edge) {
  const { required, digest } = releaseApproval(files, edge)

  if (!required) return

  // 授权只对应本次 main 提交和实际待执行清单。中途失败、账本变化后重新审核。
  assert(
    /^[a-f0-9]{40}$/.test(sha) &&
      sha !== '0'.repeat(40) &&
      approval === sha + ':' + digest,
    '须在独立维护窗口核准当前提交和升级清单。待执行 ' +
      files.join(', ') +
      '。退役及鉴权变更 ' +
      JSON.stringify(edge ?? {}) +
      '。清单摘要 ' +
      digest,
  )
}
