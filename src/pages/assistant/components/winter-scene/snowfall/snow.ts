export const CELL_SIZE = 8

const DENSITY = 0.018
const LARGE_SHARE = 0.3
const SWAY_CHANCE = 0.12
const SETTLED_SHARE = 0.3

// 单位为一次 stepSnow。大雪点落得更快，积雪随机停留后融化。
const LARGE_INTERVAL = 2
const SMALL_INTERVAL = 3
const SETTLED_MIN_LIFE = 30
const SETTLED_MAX_LIFE = 70

type Random = () => number

interface Flake {
  column: number
  row: number
  large: boolean
  wait: number
}

interface SettledFlake {
  large: boolean
  life: number
}

/** 输入框上沿。from、to 为被输入框遮住的首末列，row 为紧贴上沿的那一行。 */
export interface Ledge {
  from: number
  to: number
  row: number
}

export interface SnowField {
  columns: number
  rows: number
  ledge: Ledge
}

export interface Snow {
  flakes: Flake[]
  settled: Map<number, SettledFlake>
}

function overLedge(column: number, { from, to }: Ledge) {
  return column >= from && column <= to
}

// 首末列在圆角处，雪落到这里直接消失。
function canSettle(column: number, { from, to }: Ledge) {
  return column > from && column < to
}

function intervalOf(large: boolean) {
  return large ? LARGE_INTERVAL : SMALL_INTERVAL
}

function settledLife(random: Random) {
  return Math.round(
    SETTLED_MIN_LIFE + random() * (SETTLED_MAX_LIFE - SETTLED_MIN_LIFE),
  )
}

function createFlake(
  field: SnowField,
  random: Random,
  fromTop: boolean,
): Flake {
  const column = Math.floor(random() * field.columns)
  const large = random() < LARGE_SHARE
  const depth = overLedge(column, field.ledge) ? field.ledge.row : field.rows

  return {
    column,
    row: fromTop ? 0 : Math.floor(random() * Math.max(1, depth)),
    large,
    wait: Math.ceil(random() * intervalOf(large)),
  }
}

function flakeCount({ columns, rows, ledge }: SnowField) {
  const sheltered =
    Math.max(0, ledge.to - ledge.from + 1) * Math.max(0, rows - ledge.row)

  return Math.round(Math.max(0, columns * rows - sheltered) * DENSITY)
}

/** 打开时画面已有雪，不等第一片从顶部落下。 */
export function createSnow(field: SnowField, random: Random): Snow {
  const settled: Snow['settled'] = new Map()

  for (let column = field.ledge.from; column <= field.ledge.to; column++) {
    if (canSettle(column, field.ledge) && random() < SETTLED_SHARE)
      settled.set(column, {
        large: random() < LARGE_SHARE,
        life: settledLife(random),
      })
  }

  return {
    flakes: Array.from({ length: flakeCount(field) }, () =>
      createFlake(field, random, false),
    ),
    settled,
  }
}

/** 窗口或输入框尺寸变化后沿用仍在画面里的雪，只补足或裁掉差额。 */
export function fitSnow(snow: Snow, field: SnowField, random: Random): Snow {
  const { ledge } = field

  const flakes = snow.flakes
    .filter(
      ({ column, row }) =>
        column < field.columns &&
        row < field.rows &&
        !(overLedge(column, ledge) && row > ledge.row),
    )
    .slice(0, flakeCount(field))

  while (flakes.length < flakeCount(field))
    flakes.push(createFlake(field, random, false))

  return {
    flakes,
    settled: new Map(
      [...snow.settled].filter(([column]) => canSettle(column, ledge)),
    ),
  }
}

export function stepSnow(snow: Snow, field: SnowField, random: Random): Snow {
  const { ledge } = field
  const settled: Snow['settled'] = new Map()

  for (const [column, flake] of snow.settled) {
    if (flake.life > 1) settled.set(column, { ...flake, life: flake.life - 1 })
  }

  const flakes = snow.flakes.map((flake) => {
    if (flake.wait > 1) return { ...flake, wait: flake.wait - 1 }

    if (overLedge(flake.column, ledge) && flake.row >= ledge.row) {
      if (canSettle(flake.column, ledge))
        settled.set(flake.column, {
          large: flake.large || settled.has(flake.column),
          life: settledLife(random),
        })

      return createFlake(field, random, true)
    }

    if (flake.row + 1 >= field.rows) return createFlake(field, random, true)

    const sway = random() < SWAY_CHANCE ? (random() < 0.5 ? -1 : 1) : 0
    const column = (flake.column + sway + field.columns) % field.columns
    const row = flake.row + 1

    return {
      ...flake,
      // 不从侧面飘进输入框背后。
      column:
        overLedge(column, ledge) && row > ledge.row ? flake.column : column,
      row,
      wait: intervalOf(flake.large),
    }
  })

  return { flakes, settled }
}
