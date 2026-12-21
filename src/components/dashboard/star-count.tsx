import { StarIcon } from 'lucide-react'
import {
  GithubStars,
  GithubStarsIcon,
  GithubStarsNumber,
} from '@/components/animate-ui/primitives/animate/github-stars'

export default function StarCount({ stars }: { stars: number }) {
  return (
    <GithubStars value={stars} className='flex items-center gap-1.5'>
      <GithubStarsIcon
        icon={StarIcon}
        className='size-3.5'
        color='var(--color-amber-500)'
      />
      <span aria-hidden>
        <GithubStarsNumber className='font-medium tabular-nums' />
      </span>
    </GithubStars>
  )
}
