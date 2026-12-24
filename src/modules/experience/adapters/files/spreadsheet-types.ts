export type SpreadsheetCommand =
  | { action: 'open'; data: ArrayBuffer; extension: string }
  | { action: 'preview'; sheet: string; page: number }

export interface SpreadsheetPage {
  html: string
  page: number
  pages: number
  range: string
}

export type SpreadsheetRequest =
  | ({ mode: 'session'; id: number } & SpreadsheetCommand)
  | { mode: 'extract'; data: ArrayBuffer; extension: string }
