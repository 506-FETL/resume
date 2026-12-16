import { CoverPaperclip, HandPencil } from '../home/components/cover-marks'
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

export function Markup({ ai = false }: { ai?: boolean }) {
  return (
    <div className='proof-art' aria-hidden>
      <div className='draft-note'>
        <CoverPaperclip />
        <b>{ai ? '项目经历' : '工作经历'}</b>
        <del>{ai ? '优化体验' : '负责运营'}</del>
        <strong>{ai ? '断网后呢？' : '做了什么？'}</strong>
        <i />
        <i />
      </div>
      <Pencil />
    </div>
  )
}
