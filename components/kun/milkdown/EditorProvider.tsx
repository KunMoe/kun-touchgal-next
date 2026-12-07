'use client'

import { useLayoutEffect, useRef, useState } from 'react'

import {
  defaultValueCtx,
  Editor,
  editorViewCtx,
  editorViewOptionsCtx,
  rootCtx,
  serializerCtx
} from '@milkdown/core'
import { Milkdown, useEditor } from '@milkdown/react'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { history } from '@milkdown/plugin-history'
import { prism, prismConfig } from '@milkdown/plugin-prism'
import { listener, listenerCtx } from '@milkdown/plugin-listener'
import { clipboard } from '@milkdown/plugin-clipboard'
import { indent } from '@milkdown/plugin-indent'
import { trailing } from '@milkdown/plugin-trailing'
import { upload, uploadConfig } from '@milkdown/plugin-upload'
import { automd } from '@milkdown/plugin-automd'
import { $view } from '@milkdown/utils'
import {
  useNodeViewFactory,
  usePluginViewFactory
} from '@prosemirror-adapter/react'

import { kunDirectives } from './plugins/components/kunDirectives'
import { configureKunWriteBack } from './plugins/components/writeBack'
import { KunMilkdownPluginsMenu } from './plugins/Menu'
import {
  kunUploader,
  kunUploadWidgetFactory
} from './plugins/components/uploader'
import {
  insertKunVideoCommand,
  kunVideoNodeViewOptions,
  videoInputRule,
  videoNode
} from './plugins/components/video/videoPlugin'
import {
  insertKunLinkCommand,
  kunLinkInputRule,
  kunLinkNode,
  kunLinkNodeViewOptions
} from './plugins/components/link/linkPlugin'
import {
  MentionsListDropdown,
  slash
} from './plugins/components/mention/MentionsListDropdown'
import {
  linkCustomKeymap,
  stopLinkCommand
} from './plugins/components/stop-link/stopLinkPlugin'
import {
  placeholderCtx,
  placeholderPlugin
} from './plugins/components/placeholder/placeholderPlugin'
import { KunLoading } from '../Loading'
import { KunLossyNotice } from './LossyNotice'
import { createKunVisualSession } from './visualSession'
import type { KunRoundTripVerdict } from '~/utils/markdown/roundTrip'
import type { KunVisualSession } from './visualSession'

// TODO:
// import bash from 'refractor/lang/bash'
// import c from 'refractor/lang/c'
// import cpp from 'refractor/lang/cpp'
// import csharp from 'refractor/lang/csharp'
// import css from 'refractor/lang/css'
// import go from 'refractor/lang/go'
// import haskell from 'refractor/lang/haskell'
// import python from 'refractor/lang/python'
// import java from 'refractor/lang/java'
// import javascript from 'refractor/lang/javascript'
// import jsx from 'refractor/lang/jsx'
// import json from 'refractor/lang/json'
// import kotlin from 'refractor/lang/kotlin'
// import r from 'refractor/lang/r'
// import rust from 'refractor/lang/rust'
// import scala from 'refractor/lang/scala'
// import sql from 'refractor/lang/sql'
// import tsx from 'refractor/lang/tsx'
// import typescript from 'refractor/lang/typescript'
// import markdown from 'refractor/lang/markdown'

export interface KunVisualEditorProps {
  // 表单里的原文。只在编辑器建起来时读一次, 作为这次会话的原文: 可视化编辑器活着的
  // 时候没有别的写入者 (见 DualEditorProvider)
  value: string
  onChange: (markdown: string) => void
  // 回到代码编辑
  onLeave: () => void
}

export const EditorProvider = ({
  value,
  onChange,
  onLeave
}: KunVisualEditorProps) => {
  // 往返判定, 会话建立之前是 null
  const [verdict, setVerdict] = useState<KunRoundTripVerdict | null>(null)
  const [accepted, setAccepted] = useState(false)

  // useEditor 只取第一次渲染时的工厂函数, 之后的 onChange 经 ref 读最新的
  const onChangeRef = useRef(onChange)
  useLayoutEffect(() => {
    onChangeRef.current = onChange
  })

  // 开发模式的严格模式会把编辑器建两遍, 前一个稍后才销毁: 活着的会话不止一个
  const sessions = useRef(new Set<KunVisualSession>())

  const pluginViewFactory = usePluginViewFactory()
  const nodeViewFactory = useNodeViewFactory()

  const editor = useEditor((root) =>
    Editor.make()
      .config(configureKunWriteBack)
      .config((ctx) => {
        ctx.set(rootCtx, root)
        ctx.set(defaultValueCtx, value)

        // 写回表单的出口只有 session.write 一个 (visualSession.ts)
        let session: KunVisualSession | null = null
        ctx
          .get(listenerCtx)
          .mounted(() => {
            const view = ctx.get(editorViewCtx)
            const serialize = ctx.get(serializerCtx)
            // 有的插件要等第一个事务才动文档 (结尾不是段落时补一个空段落)。先空转一次,
            // 让它在取基线之前、在用户能把光标放进来之前落定。否则用户第一次点进编辑区
            // 带出来的就是一个改了文档的事务, automd 会借它把光标所在那一块按「去掉
            // 转义之后的 markdown」重读一遍: 写成 `\*注意\*` 的字面星号变成强调, 一个字
            // 没打, 发布出来的内容变了
            view.dispatch(view.state.tr.setMeta('addToHistory', false))

            const created = createKunVisualSession({
              source: value,
              read: () => serialize(view.state.doc),
              setEditable: (editable) =>
                view.setProps({ editable: () => editable }),
              onChange: (markdown) => onChangeRef.current(markdown)
            })
            session = created
            sessions.current.add(created)
            setVerdict(created.verdict)
          })
          // 插件把输入攒 200ms 才序列化一次 (10 万字符的介绍序列化一次约 60ms)
          .markdownUpdated((_, markdown) => session?.write(markdown))
          // 失焦时不等那 200ms: 点「提交」之前最后几个字已经在表单里
          .blur(() => session?.flush())
          // 这里只销账, 不能再序列化: 视图销毁排在各插件清理之后, 序列化器这时已经
          // 取不到; 用早先取到的那个写出来的也不是用户看到的那份文档 (空行占位
          // `<br />` 写不出来了)
          .destroy(() => {
            if (session) {
              sessions.current.delete(session)
            }
          })

        // 把选区滚进视口时避开页面顶上的遮挡 (ProseMirror 只认视口的边, 默认滚到离顶边 5px,
        // 正落在顶栏下面): 顶栏 64px (HeroUI Navbar 默认 4rem) 加吸顶的工具栏 (Menu.tsx, 一行
        // 40px; 宽 ≥ 560px 一行, 340–540px 两行, 最窄的 320px 三行), 按最坏的 64 + 120 留,
        // 宽屏上只是多留出两行余量。其余三边照 ProseMirror 的默认 (阈值 0、边距 5)
        ctx.update(editorViewOptionsCtx, (prev) => ({
          ...prev,
          scrollThreshold: { top: 184, right: 0, bottom: 0, left: 0 },
          scrollMargin: { top: 189, right: 5, bottom: 5, left: 5 }
        }))

        ctx.set(slash.key, {
          view: pluginViewFactory({
            component: MentionsListDropdown
          })
        })

        ctx.update(uploadConfig.key, (prev) => ({
          ...prev,
          uploader: kunUploader,
          uploadWidgetFactory: kunUploadWidgetFactory
        }))

        ctx.set(prismConfig.key, {
          configureRefractor: (refractor) => {
            // refractor.register(c)
            // refractor.register(bash)
            // refractor.register(cpp)
            // refractor.register(csharp)
            // refractor.register(css)
            // refractor.register(go)
            // refractor.register(haskell)
            // refractor.register(python)
            // refractor.register(markdown)
            // refractor.register(java)
            // refractor.register(javascript)
            // refractor.register(json)
            // refractor.register(jsx)
            // refractor.register(kotlin)
            // refractor.register(r)
            // refractor.register(rust)
            // refractor.register(scala)
            // refractor.register(sql)
            // refractor.register(tsx)
            // refractor.register(typescript)
          }
        })
      })
      .use(history)
      .use(commonmark)
      .use(gfm)
      .use(prism)
      .use(listener)
      .use(clipboard)
      .use(indent)
      .use(trailing)
      .use(upload)
      .use(automd)
      .use([kunDirectives].flat())
      .use(
        [
          videoNode,
          $view(videoNode, () => nodeViewFactory(kunVideoNodeViewOptions)),
          insertKunVideoCommand,
          videoInputRule
        ].flat()
      )
      .use(
        [
          insertKunLinkCommand,
          kunLinkInputRule,
          kunLinkNode,
          $view(kunLinkNode, () => nodeViewFactory(kunLinkNodeViewOptions))
        ].flat()
      )
      .use(
        [
          stopLinkCommand,
          linkCustomKeymap,
          placeholderCtx,
          placeholderPlugin,
          slash
        ].flat()
      )
  )

  // 切回代码编辑或离开页面时, 最后 200ms 的输入还攒在插件里, 而视图一销毁它就被
  // 丢掉。赶在编辑器开始销毁之前写一次: 本组件的清理先于 <Milkdown /> 的
  useLayoutEffect(() => {
    const live = sessions.current
    return () => live.forEach((session) => session.flush())
  }, [])

  // 建编辑器的过程结束了, 会话却没有建立: 初始化抛了错 (@milkdown/react 只把它打到
  // 控制台), 编辑区是空的
  const failed = !editor.loading && verdict === null
  const locked = verdict?.kind === 'lossy' && !accepted

  const accept = () => {
    sessions.current.forEach((session) => session.accept())
    setAccepted(true)
  }

  return (
    <div className="w-full min-h-64" onClick={(e) => e.stopPropagation()}>
      {failed ? (
        <p className="text-small text-danger-500">
          此文档含可视化编辑器不支持的语法, 请在代码编辑中修改
        </p>
      ) : locked ? (
        <KunLossyNotice
          excerpts={verdict.excerpts}
          onLeave={onLeave}
          onAccept={accept}
        />
      ) : (
        <KunMilkdownPluginsMenu editorInfo={editor} />
      )}

      {verdict?.kind === 'equivalent' && (
        <p className="mt-2 text-tiny text-default-500">
          可视化编辑会统一 markdown 写法, 不影响发布效果
        </p>
      )}

      {/* 初始化半途失败时视图可能已经建出来了, 但没有会话、改了也写不回去: 不让人碰 */}
      <div className={failed ? 'hidden' : 'mt-3 relative'}>
        <Milkdown />
      </div>

      {editor.loading && (
        <KunLoading className="min-h-48" hint="正在加载编辑器" />
      )}
    </div>
  )
}
