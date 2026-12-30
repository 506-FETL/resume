import type { AnyExtension } from '@tiptap/core'
import type { Awareness } from 'y-protocols/awareness'
import type { XmlFragment } from 'yjs'
import { Collaboration } from '@tiptap/extension-collaboration'
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret'
import { Highlight } from '@tiptap/extension-highlight'
import { Image } from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TextAlign } from '@tiptap/extension-text-align'
import { Typography } from '@tiptap/extension-typography'
import { Selection } from '@tiptap/extensions'
import { StarterKit } from '@tiptap/starter-kit'
import { HorizontalRule } from '../extensions/horizontal-rule'
import { ImageUploadSchema } from '../extensions/image-upload'
import type { UploadFunction } from '../extensions/image-upload'
import { createCollaborationCaret } from '../caret/caret-dom'

export interface CollabExtensionConfig {
  fragment: XmlFragment
  provider: { awareness: Awareness }
  user: {
    name: string
    color: string
    /** 稳定的人类身份标识（如登录 userId）。用于按“人”而非易变的 Yjs clientID 去重光标。 */
    id?: string
  }
}

interface BuildExtensionsOptions {
  imageUploadNode?: typeof ImageUploadSchema
  imageUpload?: { maxSize: number; upload: UploadFunction }
  onImageError?: (message: string) => void
  collab?: CollabExtensionConfig
}

/**
 * 构造 SimpleEditor 的扩展数组。
 *
 * standalone（无 `collab`）：与历史行为完全一致。
 * collaborative（有 `collab`）：关闭 StarterKit 自带 history（改由 Yjs undo/redo 接管），
 * 追加 `Collaboration`（绑定 fragment）与 `CollaborationCaret`（渲染远端光标）。
 *
 * 注意：必须保留 `horizontalRule: false`（避免与单独注册的 HorizontalRule 重复），
 * 以及 `link` 配置。
 */
export function buildEditorExtensions({
  imageUploadNode = ImageUploadSchema,
  imageUpload,
  onImageError,
  collab,
}: BuildExtensionsOptions = {}) {
  const starterKit = StarterKit.configure({
    horizontalRule: false,
    link: {
      openOnClick: false,
      enableClickSelection: true,
    },
    // 协作模式下由 Yjs 提供 undo/redo，关闭 StarterKit 自带 history 以免冲突
    ...(collab ? { undoRedo: false } : {}),
  })

  const extensions: AnyExtension[] = [
    starterKit,
    HorizontalRule,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight.configure({ multicolor: true }),
    Image,
    Typography,
    Superscript,
    Subscript,
    Selection,
    imageUploadNode.configure({
      accept: 'image/*',
      ...imageUpload,
      limit: 2,

      onError: (error) => onImageError?.(error.message),
    }),
  ]

  if (collab) {
    extensions.push(
      Collaboration.configure({ fragment: collab.fragment }),
      CollaborationCaret.configure({
        provider: collab.provider,
        user: collab.user,
        render: createCollaborationCaret,
      }),
    )
  }

  return extensions
}
