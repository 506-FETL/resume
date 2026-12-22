'use client'

import type { Editor } from '@tiptap/react'
import type { RewriteFieldContext } from '@/flows/optimization/components/ai-rewrite'
import type { CollabExtensionConfig } from '@/modules/collaboration/adapters/richtext/binding/collab-extensions'
import type { DebouncedMirror } from '@/modules/collaboration/adapters/richtext/document/mirror-debounce'
import { EditorContent, EditorContext, useEditor } from '@tiptap/react'
import * as React from 'react'
import { EditorArchive } from '@/flows/experience/library/editor-archive'
// --- Icons ---
import { ArrowLeftIcon } from '@/components/rich-text/icons/arrow-left-icon'
import { HighlighterIcon } from '@/components/rich-text/icons/highlighter-icon'
import { LinkIcon } from '@/components/rich-text/icons/link-icon'
// --- Components ---
// --- UI Primitives ---
import { Button } from '@/components/rich-text/ui-primitive/button'
import { Spacer } from '@/components/rich-text/ui-primitive/spacer'
import {
  Toolbar,
  ToolbarGroup,
  ToolbarSeparator,
} from '@/components/rich-text/ui-primitive/toolbar'
import { BlockquoteButton } from '@/components/rich-text/ui/blockquote-button'
import { CodeBlockButton } from '@/components/rich-text/ui/code-block-button'
import {
  ColorHighlightPopover,
  ColorHighlightPopoverButton,
  ColorHighlightPopoverContent,
} from '@/components/rich-text/ui/color-highlight-popover'
// --- Tiptap UI ---
import { HeadingDropdownMenu } from '@/components/rich-text/ui/heading-dropdown-menu'
import { ImageUploadButton } from '@/components/rich-text/ui/image-upload-button'
import {
  LinkButton,
  LinkContent,
  LinkPopover,
} from '@/components/rich-text/ui/link-popover'
import { ListDropdownMenu } from '@/components/rich-text/ui/list-dropdown-menu'
import { MarkButton } from '@/components/rich-text/ui/mark-button'
import { TextAlignButton } from '@/components/rich-text/ui/text-align-button'
import { UndoRedoButton } from '@/components/rich-text/ui/undo-redo-button'
// --- Hooks ---
import { useIsMobile } from '@/hooks/viewport/use-mobile'
// --- Collab rich-text ---
import { MAX_FILE_SIZE, handleImageUpload } from '../image-upload'
import { ImageUploadNode } from '@/flows/editor/rich-text/image-upload-node-extension'
import { buildEditorExtensions } from '@/modules/collaboration/adapters/richtext/binding/collab-extensions'
import { createDebouncedMirror } from '@/modules/collaboration/adapters/richtext/document/mirror-debounce'
// --- Lib ---
import '@/components/rich-text/node/blockquote-node/blockquote-node.scss'
import '@/components/rich-text/node/code-block-node/code-block-node.scss'
import '@/components/rich-text/node/horizontal-rule-node/horizontal-rule-node.scss'
import '@/components/rich-text/node/list-node/list-node.scss'
import '@/components/rich-text/node/image-node/image-node.scss'
import '@/components/rich-text/node/heading-node/heading-node.scss'
import '@/components/rich-text/node/paragraph-node/paragraph-node.scss'
// --- Styles ---
import '@fontsource-variable/noto-sans-sc/wght.css'
import '@/flows/editor/rich-text/simple/simple-editor.scss'
import { toast } from 'sonner'

const MainToolbarContent = React.memo(function MainToolbarContent({
  onHighlighterClick,
  onLinkClick,
  isMobile,
}: {
  onHighlighterClick: () => void
  onLinkClick: () => void
  isMobile: boolean
}) {
  return (
    <>
      <Spacer />

      <ToolbarGroup>
        <UndoRedoButton action='undo' />
        <UndoRedoButton action='redo' />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <HeadingDropdownMenu levels={[1, 2, 3, 4]} portal={true} />
        <ListDropdownMenu
          types={['bulletList', 'orderedList', 'taskList']}
          portal={true}
        />
        <BlockquoteButton />
        <CodeBlockButton />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <MarkButton type='bold' />
        <MarkButton type='italic' />
        <MarkButton type='strike' />
        <MarkButton type='code' />
        <MarkButton type='underline' />
        {!isMobile ? (
          <ColorHighlightPopover />
        ) : (
          <ColorHighlightPopoverButton onClick={onHighlighterClick} />
        )}
        {!isMobile ? <LinkPopover /> : <LinkButton onClick={onLinkClick} />}
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <MarkButton type='superscript' />
        <MarkButton type='subscript' />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <TextAlignButton align='left' />
        <TextAlignButton align='center' />
        <TextAlignButton align='right' />
        <TextAlignButton align='justify' />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <ImageUploadButton
          text='插入图片'
          className='shrink-0 whitespace-nowrap'
        />
      </ToolbarGroup>

      <Spacer />

      {isMobile && <ToolbarSeparator />}
    </>
  )
})

function MobileToolbarContent({
  type,
  onBack,
}: {
  type: 'highlighter' | 'link'
  onBack: () => void
}) {
  return (
    <>
      <ToolbarGroup>
        <Button data-style='ghost' aria-label='返回格式工具栏' onClick={onBack}>
          <ArrowLeftIcon className='tiptap-button-icon' />
          {type === 'highlighter' ? (
            <HighlighterIcon className='tiptap-button-icon' />
          ) : (
            <LinkIcon className='tiptap-button-icon' />
          )}
        </Button>
      </ToolbarGroup>

      <ToolbarSeparator />

      {type === 'highlighter' ? (
        <ColorHighlightPopoverContent />
      ) : (
        <LinkContent />
      )}
    </>
  )
}

interface SimpleEditorProps {
  content?: string
  onChange?: (editor: Editor) => void
  fieldContext?: RewriteFieldContext
  collab?: CollabExtensionConfig
}

export function SimpleEditor({
  content = '',
  onChange = () => {},
  fieldContext,
  collab,
}: SimpleEditorProps) {
  const isMobile = useIsMobile()

  const [mobileView, setMobileView] = React.useState<
    'main' | 'highlighter' | 'link'
  >('main')

  const showHighlighter = React.useCallback(
    () => setMobileView('highlighter'),
    [],
  )

  const showLink = React.useCallback(() => setMobileView('link'), [])

  const toolbarRef = React.useRef<HTMLDivElement>(null)
  const isCollab = Boolean(collab)

  const editor = useEditor(
    {
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: {
          autocomplete: 'off',
          autocorrect: 'off',
          autocapitalize: 'off',
          'aria-label': '正文编辑区',
          class: 'simple-editor',
        },
      },
      extensions: buildEditorExtensions({
        imageUploadNode: ImageUploadNode,
        imageUpload: { maxSize: MAX_FILE_SIZE, upload: handleImageUpload },
        collab,
        onImageError: (message) => toast.error(message),
      }),
      // 协作模式下 Yjs 是内容真源，不能传初始 content（否则每个 peer 都注入导致重复）
      ...(isCollab ? {} : { content }),
      // 模式切换（standalone <-> collaborative）或 fragment 变化时重建编辑器实例，
      // 因 useEditor 仅在创建时读取 extensions
    },
    [isCollab, collab?.fragment],
  )

  // 使用 ref 存储 onChange 回调，避免 useEffect 依赖变化导致重复注册
  const onChangeRef = React.useRef(onChange)

  onChangeRef.current = onChange

  // 跟踪是否由外部 setContent 触发的更新，避免循环
  const isSettingContentRef = React.useRef(false)

  // 协作模式：把 onUpdate 产出的 HTML 去抖镜像给父组件（落 Automerge 供 preview/PDF/历史）。
  // 卸载时 flush，避免丢失最后 <300ms 的编辑。
  const mirrorRef = React.useRef<DebouncedMirror<Editor> | null>(null)

  React.useEffect(() => {
    if (!isCollab) {
      mirrorRef.current = null

      return
    }

    const mirror = createDebouncedMirror<Editor>((ed) => {
      onChangeRef.current(ed)
    }, 300)

    mirrorRef.current = mirror

    return () => {
      mirror.flush()
      mirrorRef.current = null
    }
  }, [isCollab])

  // 注册 onUpdate 事件处理
  React.useEffect(() => {
    if (!editor) return

    const handleUpdate = () => {
      // 如果是 setContent 触发的更新，不通知父组件
      if (isSettingContentRef.current) {
        return
      }
      // 协作模式：去抖镜像；standalone：即时回调
      if (mirrorRef.current) {
        mirrorRef.current.run(editor)
      } else {
        onChangeRef.current(editor)
      }
    }

    editor.on('update', handleUpdate)

    return () => {
      editor.off('update', handleUpdate)
    }
  }, [editor])

  // 处理外部 content 变化（仅 standalone；协作模式 Yjs 是真源，忽略 content prop）
  const prevContentRef = React.useRef(content)

  React.useEffect(() => {
    if (!editor || isCollab) return

    // 只有当外部 content 真正变化时才设置
    // 比较 HTML 内容而不是引用
    const currentHtml = editor.getHTML()

    if (content !== prevContentRef.current && content !== currentHtml) {
      isSettingContentRef.current = true
      editor.commands.setContent(content)
      isSettingContentRef.current = false
    }

    prevContentRef.current = content
  }, [content, editor, isCollab])

  React.useEffect(() => {
    if (!isMobile && mobileView !== 'main') {
      setMobileView('main')
    }
  }, [isMobile, mobileView])

  // 协作模式：把最新身份直接推进 Yjs awareness。
  // 不通过 CollaborationCaret 的 updateUser 命令，避免模式切换时旧的 standalone
  // editor 尚未被 useEditor 重建、命令尚不存在的竞态。
  const collabAwareness = collab?.provider.awareness
  const collabUserName = collab?.user.name
  const collabUserColor = collab?.user.color
  const collabUserId = collab?.user.id

  React.useEffect(() => {
    if (!collabAwareness || collabUserName == null) {
      return
    }

    collabAwareness.setLocalStateField('user', {
      name: collabUserName,
      color: collabUserColor,
      id: collabUserId,
    })
  }, [collabAwareness, collabUserName, collabUserColor, collabUserId])

  const editorContextValue = React.useMemo(() => ({ editor }), [editor])

  return (
    <div className='simple-editor-wrapper'>
      <EditorContext value={editorContextValue}>
        <Toolbar
          ref={toolbarRef}
          className={
            mobileView === 'link' ? '[&>.tiptap-card]:shrink-0' : undefined
          }
        >
          {editor && fieldContext?.fieldLabel && (
            <>
              <ToolbarGroup>
                <EditorArchive
                  editor={editor}
                  fieldLabel={fieldContext.fieldLabel}
                />
              </ToolbarGroup>
              <ToolbarSeparator />
            </>
          )}
          {mobileView === 'main' ? (
            <MainToolbarContent
              onHighlighterClick={showHighlighter}
              onLinkClick={showLink}
              isMobile={isMobile}
            />
          ) : (
            <MobileToolbarContent
              type={mobileView === 'highlighter' ? 'highlighter' : 'link'}
              onBack={() => setMobileView('main')}
            />
          )}
        </Toolbar>

        <EditorContent
          editor={editor}
          role='presentation'
          className='simple-editor-content'
        />
      </EditorContext>
    </div>
  )
}
