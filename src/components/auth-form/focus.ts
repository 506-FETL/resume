import { createContext } from 'react'

export type ActiveField = 'email' | 'password' | 'peek' | null

export const AuthFocusContext = createContext<(field: ActiveField) => void>(
  () => {},
)
