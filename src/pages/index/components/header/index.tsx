import type { MouseEventHandler } from 'react'
import { PageHeader } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'

interface HeaderProps {
  onCreate: MouseEventHandler<HTMLButtonElement>
}

function Header({ onCreate }: HeaderProps) {
  return (
    <PageHeader
      title='最近简历'
      actions={
        <Button variant='outline' onClick={onCreate}>
          创建简历
        </Button>
      }
    />
  )
}

export default Header
