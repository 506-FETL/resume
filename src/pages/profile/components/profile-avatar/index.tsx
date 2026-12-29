import type { ChangeEvent } from 'react'
import type { AvatarCropShape, AvatarPercentCrop } from '../../types'
import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { CurrentUserAvatar } from '@/modules/identity/flows/components/current-user-avatar'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { createCroppedImageFile } from '@/lib/media/crop-image'
import {
  beginProfileEdit,
  changeAvatar,
  isCurrentProfileEdit,
} from '@/modules/identity/adapters/profile-service'
import { MAX_AVATAR_SIZE } from '../../const'
import { AvatarCropDialog } from '../avatar-crop-dialog'

interface PendingAvatarSelection {
  edit: NonNullable<ReturnType<typeof beginProfileEdit>>
  name: string
  src: string
}

export function ProfileAvatar() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [cropOpen, setCropOpen] = useState(false)

  const [pendingAvatar, setPendingAvatar] =
    useState<PendingAvatarSelection | null>(null)

  useEffect(() => {
    return () => {
      if (pendingAvatar?.src) URL.revokeObjectURL(pendingAvatar.src)
    }
  }, [pendingAvatar])

  const clearPendingAvatar = () => {
    if (pendingAvatar?.src) URL.revokeObjectURL(pendingAvatar.src)

    setPendingAvatar(null)
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]

    if (!file) {
      e.target.value = ''

      return
    }

    // 验证文件类型
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件')
      e.target.value = ''

      return
    }

    // 验证文件大小（最大 5MB）
    if (file.size > MAX_AVATAR_SIZE) {
      toast.error('图片大小不能超过 5MB')
      e.target.value = ''

      return
    }

    clearPendingAvatar()

    const edit = beginProfileEdit('avatar_url')

    if (!edit) return

    setPendingAvatar({
      edit,
      name: file.name,
      src: URL.createObjectURL(file),
    })

    setCropOpen(true)
    e.target.value = ''
  }

  const handleCropOpenChange = (open: boolean) => {
    if (uploading) return

    setCropOpen(open)
    // 退出动画期间保留裁剪内容；下一次选图或卸载时释放对象 URL。
  }

  const handleCropConfirm = async (
    crop: AvatarPercentCrop,
    shape: AvatarCropShape,
  ) => {
    if (!pendingAvatar) return

    setUploading(true)

    try {
      const croppedFile = await createCroppedImageFile({
        imageSrc: pendingAvatar.src,
        crop,
        fileName: pendingAvatar.name,
        shape,
        mimeType: 'image/webp',
        outputSize: 192,
      })

      await changeAvatar(croppedFile, pendingAvatar.edit)

      if (!isCurrentProfileEdit(pendingAvatar.edit)) return

      toast.success('头像更新成功')
      setCropOpen(false)
    } catch (error) {
      if (!isCurrentProfileEdit(pendingAvatar.edit)) return

      const message = error instanceof Error ? error.message : '未知错误'

      toast.error(`头像上传失败，请稍后重试：${message}`)
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <div className='flex shrink-0'>
        <Button
          aria-label={uploading ? '正在上传头像' : '更换头像'}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            fileInputRef.current?.click()
          }}
          disabled={uploading}
          variant='ghost'
          size='icon'
          className='relative size-16 rounded-full @min-[780px]/profile:size-[78px]'
        >
          <CurrentUserAvatar className='size-full [&_svg]:size-7' />
          <span className='absolute -right-0.5 -bottom-0.5 grid size-[30px] place-items-center rounded-full border bg-card text-foreground shadow-sm group-hover/button:bg-muted'>
            {uploading ? <Spinner /> : <Camera className='size-[15px]' />}
          </span>
        </Button>
        <input
          ref={fileInputRef}
          type='file'
          accept='image/*'
          onChange={handleFileChange}
          className='hidden'
        />
      </div>

      <AvatarCropDialog
        open={cropOpen}
        image={pendingAvatar?.src ?? null}
        submitting={uploading}
        onOpenChange={handleCropOpenChange}
        onConfirm={handleCropConfirm}
      />
    </>
  )
}
