'use client'

import { $command, $inputRule, $node } from '@milkdown/utils'
import { Node } from '@milkdown/prose/model'
import { InputRule } from '@milkdown/prose/inputrules'
import {
  useNodeViewContext,
  type ReactNodeViewUserOptions
} from '@prosemirror-adapter/react'
import dynamic from 'next/dynamic'
import {
  parseKunVideoAttrs,
  readKunDirective
} from '~/utils/markdown/kunDialect'

const KunVideoPlayer = dynamic(
  () => import('./KunVideoPlayer').then((mod) => mod.KunVideoPlayer),
  { ssr: false }
)

// leaf 节点: 从不带子节点。之前声明的 block+ 只会让 transformer 的 createAndFill
// 塞进一个隐形空段落, 也会让 adapter 的 nodeView 多挂一个永不附着的 contentDOM
export const videoNode = $node('kun-video', () => ({
  group: 'block',
  selectable: true,
  draggable: true,
  atom: true,
  isolating: true,
  defining: true,
  marks: '',
  attrs: {
    src: { default: '' }
  },
  parseDOM: [
    {
      tag: 'div[data-video-player]',
      getAttrs: (dom) =>
        parseKunVideoAttrs({ src: dom.getAttribute('data-src') }) ?? false
    }
  ],
  // 只服务剪贴板 / 拖拽的 HTML 序列化, 编辑器内的实际渲染走下方 nodeView
  toDOM: (node: Node) => [
    'div',
    { 'data-video-player': '', 'data-src': node.attrs.src }
  ],
  // 只认方言插件标记过的节点: 属性已按发布端的同一份规则校验
  parseMarkdown: {
    match: (node) => readKunDirective(node, 'kun-video') !== null,
    runner: (state, node, type) => {
      state.addNode(type, readKunDirective(node, 'kun-video') ?? undefined)
    }
  },
  toMarkdown: {
    match: (node) => node.type.name === 'kun-video',
    runner: (state, node) => {
      state.addNode('leafDirective', undefined, undefined, {
        name: 'kun-video',
        attributes: node.attrs
      })
    }
  }
}))

const KunVideoView = () => {
  const { node } = useNodeViewContext()
  return <KunVideoPlayer src={node.attrs.src} />
}

// React 生命周期交给 @prosemirror-adapter: 节点销毁 / 编辑器卸载时摘掉 portal,
// KunVideoPlayer 才会卸载、放掉在途的下载。旧写法在 toDOM 里 createRoot 且从不 unmount,
// 每个播放器实例向 document 注册的监听会把整棵 fiber 树钉住
export const kunVideoNodeViewOptions: ReactNodeViewUserOptions = {
  component: KunVideoView,
  as: () => {
    const dom = document.createElement('div')
    // 与发布后的点击占位同样的 16:9 黑底: 播放器的分块取回来之前先把位置占住。不写 overflow-hidden:
    // 圆角由播放器自己裁, 外壳再裁会把它画在外面的键盘焦点环裁掉
    dom.className = 'my-4 aspect-video w-full rounded-xl bg-black shadow-lg'
    return dom
  }
}

interface InsertKunVideoCommandPayload {
  src: string
}

export const insertKunVideoCommand = $command(
  'InsertKunVideo',
  (ctx) =>
    (payload: InsertKunVideoCommandPayload = { src: '' }) =>
    (state, dispatch) => {
      // 发布端不认的地址不建节点: 否则编辑器里是播放器, 发布后却是一行原文
      const attrs = parseKunVideoAttrs({ src: payload.src })
      if (!attrs) {
        return false
      }
      if (!dispatch) {
        return true
      }
      const node = videoNode.type(ctx).create(attrs)
      if (!node) {
        return true
      }
      dispatch(state.tr.replaceSelectionWith(node).scrollIntoView())
      return true
    }
)

// 打完 {{kun-video="地址"}} 的最后一个字时换成视频块。驱动输入规则的是 milkdown core 的
// customInputRules (@milkdown/prose), 不是 prosemirror-inputrules 的 run(): 它拿光标前最多
// 500 字加上刚打的字去匹配, 交给 handler 的 start 是「光标 - (匹配长度 - 刚打的字长)」, 即
// 默认匹配串在光标处结束; 回车时还以 "\n" 再跑一遍全部规则。所以:
// - 正则末尾的 `$` 不能少: 少了它, 光标前任何一处字面的写法 (行内代码里、转义过的、在代码
//   编辑里手写的) 都会让之后的每次按键与回车从光标往前删掉一段字, 换成一个块
// - 替换的起点就是 start, 不减 1 (减了就吞掉写法前的一个字); replaceRangeWith 在整段只有
//   这一串时连段落一起换掉 (不留空段), 在段中时拆成前后两段
// - inCodeMark: false: 刚打的字在行内代码里、或匹配到的那一串带行内代码, 就不转换
// 行为由 components/kun/milkdown/__tests__/blockShortcutInputRule.test.ts 钉住
export const videoInputRule = $inputRule(
  (ctx) =>
    new InputRule(
      // eg: {{kun-video="https://cloud.touchgaloss.com/2023/05/f15179024920231109233759.mp4"}}
      /{{kun-video="(?<src>[^"]+)?"?\}}$/,
      (state, match, start, end) => {
        const [matched, src = ''] = match
        const attrs = matched ? parseKunVideoAttrs({ src }) : null
        if (!attrs) {
          return null
        }
        return state.tr.replaceRangeWith(
          start,
          end,
          videoNode.type(ctx).create(attrs)
        )
      },
      { inCodeMark: false }
    )
)
