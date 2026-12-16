import { HandPencil, PaperMark } from '../home/components/cover-marks'
import {
  FolderBack,
  FolderPocket,
  FolderMascot,
} from '../home/components/version-demo/folder-art'
import { Portrait } from '../home/components/feature-guide/story-art/portrait'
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

export function Archive() {
  return (
    <svg
      viewBox='0 -10 600 470'
      className='archive'
      aria-hidden
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <FolderBack />
      <g className='file-leaf'>
        <path
          d='M111 26L454 16 486 51 483 239 110 238Z'
          fill='#fffdf6'
          stroke='#1f2535'
          strokeWidth='4'
        />
        <path
          d='M454 17 L453 53 486 51'
          stroke='#1f2535'
          fill='#bad4f2'
          strokeWidth='4'
        />
        <Portrait />
        <path d='M140 61l69-2' stroke='#ffdb61' strokeWidth='17' />
        <text x='135' y='115' fontSize='48' fontWeight='bold' fill='#172541'>
          个人简历
        </text>
        <path
          d='M139 145l196-5M140 170l293-5M140 193l270-4'
          stroke='#72839a'
          strokeWidth='5'
        />
      </g>
      <FolderMascot />
      <FolderPocket />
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

export function Revision() {
  return (
    <div className='draft-note' aria-hidden>
      <div className='draft-sheet'>
        <b>项目经历</b>
        <del>优化体验</del>
        <i />
        <i />
        <i />
      </div>
      <svg
        className='ink-arrow'
        viewBox='0 0 98 91'
        fill='none'
        stroke='var(--blue)'
        strokeWidth='4'
        strokeLinecap='round'
        strokeLinejoin='round'
      >
        <path d='M5 17C28 1 56 6 56 23C56 36 34 35 39 22C46 5 91 24 80 83M68 67L80 85L96 70' />
      </svg>
      <div className='reply'>
        <span>
          <PaperMark />
        </span>
        <strong>断网后呢？</strong>
        <svg
          className='reply-rays'
          viewBox='0 0 48 40'
          fill='none'
          stroke='currentColor'
          strokeWidth='5'
          strokeLinecap='round'
        >
          <path d='M6 20L10 4M21 24L37 10M27 35L44 33' />
        </svg>
      </div>
    </div>
  )
}
