'use client'

import { EditorProvider } from './EditorProvider'
import { MilkdownProvider } from '@milkdown/react'
import { ProsemirrorAdapterProvider } from '@prosemirror-adapter/react'
import '~/styles/editor.css'
import type { KunVisualEditorProps } from './EditorProvider'

export const KunEditorImpl = (props: KunVisualEditorProps) => {
  return (
    <MilkdownProvider>
      <ProsemirrorAdapterProvider>
        <EditorProvider {...props} />
      </ProsemirrorAdapterProvider>
    </MilkdownProvider>
  )
}

export default KunEditorImpl
