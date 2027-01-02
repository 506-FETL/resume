import { QuotaCardSkeleton } from '@/modules/model/flows/components/quota/skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import {
  LoginRow,
  LoginSection,
  PreferencesLayout,
  ProfileFolder,
  ProfileLayout,
} from '@/modules/identity/ui/profile/profile-layout'

export function ProfilePageSkeleton() {
  return (
    <ProfileLayout loading>
      <ProfileFolder
        identity={
          <div className='flex items-center gap-4'>
            <div className='relative shrink-0'>
              <Skeleton className='size-16 rounded-full @min-[780px]/profile:size-[78px]' />
              <Skeleton className='absolute -right-0.5 -bottom-0.5 size-[30px] rounded-full ring-2 ring-card' />
            </div>
            <div className='flex items-center gap-3'>
              <Skeleton className='h-6 w-16' />
              <Skeleton className='size-4' />
            </div>
          </div>
        }
        dates={['注册时间', '最后更新'].map((label) => (
          <div key={label} className='flex items-center justify-between gap-3'>
            <dt className='text-muted-foreground'>{label}</dt>
            <dd>
              <Skeleton className='h-4 w-28' />
            </dd>
          </div>
        ))}
      />
      <LoginSection>
        {['登录邮箱', '登录方式', '当前设备', '最近登录'].map((label, i) => (
          <LoginRow
            key={label}
            label={label}
            action={i < 2 ? <Skeleton className='h-8 w-[74px]' /> : undefined}
          >
            <Skeleton
              className={i % 2 === 0 ? 'h-5 w-40 max-w-full' : 'h-5 w-16'}
            />
          </LoginRow>
        ))}
      </LoginSection>
      <section aria-label='AI 每日额度'>
        <div className='mb-3 flex items-center gap-2'>
          <h2 className='text-base leading-6 font-semibold sm:text-[17px]'>
            AI 每日额度
          </h2>
          <Skeleton className='size-4 rounded-full' />
        </div>
        <QuotaCardSkeleton />
      </section>
      <section
        className='min-w-0 @min-[780px]/profile:row-span-2'
        aria-label='AI 服务'
      >
        <div className='flex items-center justify-between gap-2 @min-[780px]/profile:-mt-1'>
          <h2 className='text-base font-semibold sm:text-[17px]'>AI 服务</h2>
          <Skeleton className='h-8 w-24' />
        </div>
        <Skeleton className='mt-2 h-16 w-full' />
      </section>
      <PreferencesLayout>
        {[0, 1, 2].map((id) => (
          <div key={id} className='min-w-0'>
            <Skeleton className='aspect-[2] w-full rounded-lg' />
            <Skeleton className='mx-auto mt-3 h-[1lh] w-12 text-xs sm:text-[13px]' />
          </div>
        ))}
      </PreferencesLayout>
    </ProfileLayout>
  )
}
