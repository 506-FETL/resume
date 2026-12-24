import { describe, expect, it } from 'vitest'
import {
  createSnow,
  fitSnow,
  stepSnow,
  type Snow,
  type SnowField,
} from '../snow'

const field: SnowField = {
  columns: 100,
  rows: 60,
  ledge: { from: 20, to: 79, row: 40 },
}

// 固定序列，避免偶发失败。
function sequence(seed = 1) {
  let state = seed

  return () => {
    state = (state * 16807) % 2147483647

    return state / 2147483647
  }
}

function behindComposer(target: SnowField) {
  const { from, to, row } = target.ledge

  return (flake: { column: number; row: number }) =>
    flake.column >= from && flake.column <= to && flake.row > row
}

describe('冬日雪景', () => {
  it('雪点始终在画面网格内，不落到输入框背后，数量保持不变', () => {
    const random = sequence()
    let snow = createSnow(field, random)
    const count = snow.flakes.length

    for (let step = 0; step < 600; step++) {
      snow = stepSnow(snow, field, random)

      expect(snow.flakes).toHaveLength(count)
      expect(snow.flakes.some(behindComposer(field))).toBe(false)

      expect(
        snow.flakes.every(
          ({ column, row }) =>
            Number.isInteger(column) &&
            Number.isInteger(row) &&
            column >= 0 &&
            column < field.columns &&
            row >= 0 &&
            row < field.rows,
        ),
      ).toBe(true)
    }
  })

  it('落到输入框上沿的雪先积住，停留后融化', () => {
    const random = sequence()

    const landed = stepSnow(
      {
        flakes: [{ column: 50, row: 40, large: true, wait: 1 }],
        settled: new Map(),
      },
      field,
      random,
    )

    expect([...landed.settled.keys()]).toEqual([50])
    expect(landed.flakes[0].row).toBe(0)

    let melting: Snow = { ...landed, flakes: [] }

    for (let step = 0; step < 70; step++)
      melting = stepSnow(melting, field, random)

    expect(melting.settled.size).toBe(0)
  })

  it('落在输入框圆角处的雪直接消失，不留积雪', () => {
    const landed = stepSnow(
      {
        flakes: [20, 79].map((column) => ({
          column,
          row: 40,
          large: true,
          wait: 1,
        })),
        settled: new Map(),
      },
      field,
      sequence(),
    )

    expect(landed.settled.size).toBe(0)
    expect(landed.flakes.map(({ row }) => row)).toEqual([0, 0])
  })

  it('长时间运行后积雪稀疏，不会铺满输入框', () => {
    const random = sequence()
    let snow = createSnow(field, random)

    for (let step = 0; step < 2000; step++) snow = stepSnow(snow, field, random)

    const width = field.ledge.to - field.ledge.from + 1

    expect(snow.settled.size).toBeGreaterThan(width * 0.1)
    expect(snow.settled.size).toBeLessThan(width * 0.6)
  })

  it('输入框上移或窗口变窄后，雪点和积雪都收进新范围', () => {
    const random = sequence()

    const next: SnowField = {
      columns: 50,
      rows: 60,
      ledge: { from: 5, to: 44, row: 20 },
    }

    const snow = fitSnow(createSnow(field, random), next, random)

    expect(snow.flakes.every(({ column }) => column < 50)).toBe(true)
    expect(snow.flakes.some(behindComposer(next))).toBe(false)

    expect(
      [...snow.settled.keys()].every((column) => column > 5 && column < 44),
    ).toBe(true)
  })
})
