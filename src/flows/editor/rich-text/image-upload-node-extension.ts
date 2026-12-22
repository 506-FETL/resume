import { ReactNodeViewRenderer } from '@tiptap/react'
import { ImageUploadSchema } from '@/modules/collaboration/adapters/richtext/extensions/image-upload'
import { ImageUploadNode as ImageUploadNodeComponent } from '@/components/rich-text/node/image-upload-node/image-upload-node'

export type {
  ImageUploadNodeOptions,
  UploadFunction,
} from '@/modules/collaboration/adapters/richtext/extensions/image-upload'

export const ImageUploadNode = ImageUploadSchema.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageUploadNodeComponent)
  },

  /**
   * Adds Enter key handler to trigger the upload component when it's selected.
   */
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { selection } = editor.state
        const { nodeAfter } = selection.$from

        if (
          nodeAfter &&
          nodeAfter.type.name === 'imageUpload' &&
          editor.isActive('imageUpload')
        ) {
          const nodeEl = editor.view.nodeDOM(selection.$from.pos)

          if (nodeEl && nodeEl instanceof HTMLElement) {
            // Since NodeViewWrapper is wrapped with a div, we need to click the first child
            const firstChild = nodeEl.firstChild

            if (firstChild && firstChild instanceof HTMLElement) {
              firstChild.click()

              return true
            }
          }
        }

        return false
      },
    }
  },
})

export default ImageUploadNode
