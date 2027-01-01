import { visit } from 'unist-util-visit'
import { readKunDirective } from '~/utils/markdown/kunDialect'
import {
  KUN_VIDEO_PLAY_BADGE_CLASS,
  KUN_VIDEO_PLAY_ICON
} from '~/constants/video'
import type { Plugin } from 'unified'
import type { Node } from 'unist'

export const remarkKunVideo: Plugin<[], Node> = () => {
  return (tree) => {
    visit(tree, (node: any) => {
      const attrs = readKunDirective(node, 'kun-video')
      if (attrs) {
        const { src } = attrs
        const data = node.data

        data.hName = 'div'
        data.hProperties = {
          'data-video-player': '',
          'data-src': src,
          role: 'button',
          tabIndex: 0,
          'aria-label': '加载视频播放器',
          // 键盘焦点环与播放器自己的那一圈同样的画法 (styles/video-player.css 的 --media-focus-ring-color):
          // 浏览器缺省的那一圈贴着黑底、颜色也近黑, 看不出来
          className:
            'group relative w-full my-4 aspect-video cursor-pointer overflow-hidden rounded-xl bg-black text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
        }
        // 点击之后由 IntroductionTab 换成播放器。中间的播放键见 constants/video.ts
        data.hChildren = [
          {
            type: 'element',
            tagName: 'div',
            properties: {
              className: 'absolute inset-0 flex items-center justify-center'
            },
            children: [
              {
                type: 'element',
                tagName: 'div',
                properties: { className: KUN_VIDEO_PLAY_BADGE_CLASS },
                children: [
                  {
                    type: 'element',
                    tagName: 'svg',
                    properties: {
                      'aria-hidden': 'true',
                      fill: 'currentColor',
                      height: KUN_VIDEO_PLAY_ICON.size,
                      viewBox: KUN_VIDEO_PLAY_ICON.viewBox,
                      width: KUN_VIDEO_PLAY_ICON.size
                    },
                    children: [
                      {
                        type: 'element',
                        tagName: 'path',
                        properties: { d: KUN_VIDEO_PLAY_ICON.path },
                        children: []
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      }
    })
  }
}
