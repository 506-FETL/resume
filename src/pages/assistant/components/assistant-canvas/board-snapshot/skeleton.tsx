import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table'

export function BoardSnapshotSkeleton() {
  return (
    <LoadingRegion label='正在加载求职看板' className='p-3'>
      <Table>
        <TableHeader>
          <TableRow>
            {['公司', '岗位', '状态'].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {[1, 2, 3].map((row) => (
            <TableRow key={row}>
              <TableCell>
                <Skeleton className='h-4 w-16 max-w-full' />
              </TableCell>
              <TableCell>
                <Skeleton className='h-4 w-14 max-w-full' />
              </TableCell>
              <TableCell>
                <Skeleton className='h-5 w-10 rounded-full' />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </LoadingRegion>
  )
}
