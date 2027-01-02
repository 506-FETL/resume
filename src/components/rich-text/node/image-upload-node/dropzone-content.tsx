import * as React from 'react'

import { CloudUploadIcon, FileCornerIcon, FileIcon } from './icons'

export const DropZoneContent: React.FC<{ maxSize: number; limit: number }> = ({
  maxSize,
  limit,
}) => (
  <>
    <div className='tiptap-image-upload-dropzone'>
      <FileIcon />
      <FileCornerIcon />
      <div className='tiptap-image-upload-icon-container'>
        <CloudUploadIcon />
      </div>
    </div>

    <div className='tiptap-image-upload-content'>
      <span className='tiptap-image-upload-text'>
        <em>上传图片</em>
      </span>
      <span className='tiptap-image-upload-subtext'>
        最多 {limit} 张 · 每张限 {maxSize / 1024 / 1024} MB
      </span>
    </div>
  </>
)
