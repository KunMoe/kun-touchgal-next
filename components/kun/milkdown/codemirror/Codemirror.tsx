import { FC, useEffect, useLayoutEffect, useRef } from 'react'
import { createCodeMirrorState, createCodeMirrorView } from './setup'

export interface CodemirrorProps {
  markdown: string
  onChange: (getString: () => string) => void
}

export const Codemirror: FC<CodemirrorProps> = ({ markdown, onChange }) => {
  const divRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<ReturnType<typeof createCodeMirrorView>>(null)

  useLayoutEffect(() => {
    if (!divRef.current) {
      return
    }

    const editor = createCodeMirrorView({
      root: divRef.current,
      onChange,
      content: markdown
    })
    editorRef.current = editor

    return () => {
      editor.destroy()
    }
  }, [onChange])

  useEffect(() => {
    if (
      editorRef.current &&
      editorRef.current.state.doc.toString() !== markdown
    ) {
      const state = createCodeMirrorState({
        onChange,
        content: markdown
      })
      editorRef.current.setState(state)
    }
  }, [markdown, onChange])

  return <div className="flex-1" ref={divRef} />
}
