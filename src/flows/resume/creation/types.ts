import type { MouseEvent } from 'react'
import type { ORDERType } from '@/modules/resume/contracts/snapshot'

export type CreationEntry = 'choose' | 'import' | 'profile' | 'blank' | 'resume'

export type OnResumeCreated = (id: string, source: 'online' | 'offline') => void

export type OpenCreation = (
  event: MouseEvent<HTMLButtonElement>,
  entry?: CreationEntry,
) => void

export type CreationStep =
  | 'choose'
  | 'profile'
  | 'import'
  | 'review'
  | 'template'
  | 'details'
  | 'job'

export interface ReviewField {
  key: string
  label: string
  kind?: 'rich' | 'duration' | 'number' | 'select'
  options?: string[]
}

export interface ReviewModule {
  section: ORDERType
  arrayKey?: string
  fields: ReviewField[]
}
