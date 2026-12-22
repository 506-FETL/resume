import type { Sample } from '../catalog/samples/catalog'
import { HandPencil } from '../../home/components/cover-marks'
import type { ReactNode } from 'react'

export function Scribble({ children }: { children: ReactNode }) {
  return (
    <span className='swash'>
      {children}
      <svg viewBox='0 0 210 22' aria-hidden preserveAspectRatio='none'>
        <path
          d='M5 14Q98 0 204 10L40 19'
          fill='none'
          stroke='currentColor'
          strokeLinecap='round'
          strokeLinejoin='round'
          strokeWidth='6'
        />
      </svg>
    </span>
  )
}

export function Pencil() {
  return (
    <svg
      className='pencil'
      aria-hidden
      viewBox='-9 -107 140 122'
      strokeLinecap='round'
      strokeLinejoin='round'
    >
      <HandPencil />
    </svg>
  )
}

export function Binding() {
  return (
    <div className='binding' aria-hidden>
      {Array.from({ length: 6 }, (_, index) => (
        <svg key={index} viewBox='0 0 52 20' fill='var(--ink)'>
          <circle cx='7' cy='12' r='6' />
          <circle cx='45' cy='12' r='6' />
          <g fill='none' strokeLinecap='round'>
            <path
              d='M7 12C12 1 40 1 45 12'
              stroke='var(--ink)'
              strokeWidth='7'
            />
            <path
              d='M7 12C12 1 40 1 45 12'
              stroke='#ffcf58'
              strokeWidth='3.5'
            />
            <path d='M13 6Q19 3 27 3' stroke='#fffef5' strokeWidth='1.8' />
          </g>
        </svg>
      ))}
    </div>
  )
}

export function MarkedLine({ item }: { item: Sample }) {
  const [start, end] = item.focus.split(item.mark)

  return (
    <>
      {start}
      <mark>{item.mark}</mark>
      {end}
    </>
  )
}
