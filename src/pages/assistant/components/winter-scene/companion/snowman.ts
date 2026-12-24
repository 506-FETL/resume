const COLORS = {
  hat: '#50514c',
  coal: '#191917',
  nose: '#e29a7f',
  snow: '#edf5fb',
  shade: '#c0dbef',
} as const

const SYMBOLS: Record<string, keyof typeof COLORS> = {
  H: 'hat',
  K: 'coal',
  N: 'nose',
  W: 'snow',
  S: 'shade',
}

// 每个字符是一个像素，空位用点表示。
const ROWS = [
  '......HHHHH......',
  '......HHHHH......',
  '......HHHHH......',
  '......HHHHH......',
  '......HHHHH......',
  '...HHHHHHHHHHH...',
  '.....SSSWWWW.....',
  '....SSWKWWWKW....',
  '....SSWWWWNNNNN..',
  '....SSWWWWWWW....',
  '....SSWWWWWWW....',
  '....SSSWWWSSS....',
  '...SSSSSSSSSW....',
  '...SSSSWWWKWWW...',
  '...SSSWWWWWWWW...',
  '...SSSWWWWKWWW...',
  '...SSSWWWWWWWW...',
  '..SSSSWWWWWWWS...',
  '..SSSSSSWWWSSS...',
  '..SSSSSSSSSSWWW..',
  '.SSSWWWWWWWWWWW..',
  '.SSSWWWWWWWWWWW..',
  '.SSSWWWWWWWWWWW..',
  'SSSSSWWWWWWWWWWW.',
  'SSSSSSSWWWWWWWWW.',
  '.SSSSSSSSSSSSSS..',
]

/** 同色像素合成一条路径，避免逐像素生成节点。 */
export const SNOWMAN_PATHS = Object.entries(SYMBOLS).map(([symbol, name]) => ({
  name,
  color: COLORS[name],
  d: ROWS.flatMap((row, y) =>
    [...row.matchAll(new RegExp(`${symbol}+`, 'g'))].map(
      ({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`,
    ),
  ).join(''),
}))
