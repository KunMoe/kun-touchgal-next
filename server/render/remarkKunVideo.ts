import { visit } from 'unist-util-visit'
import { readKunDirective } from '~/utils/markdown/kunDialect'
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
        // 点击之后由 IntroductionTab 换成播放器。中间的播放键照着播放器开播前的样子画 (Video.js Neutral
        // 皮肤居中的那一枚: 同一个图形, 大小相近), 换上去时不跳眼。纯黑底上皮肤那层半透明的黑看不见,
        // 这里改用半透明的白。
        // 三角形的形心在它包围盒中心的左边 (18 格里 x ≈ 7.97, 画布中心是 9): 按包围盒摆在圆里, 重心
        // 偏左。viewBox 从 -1 起, 图形整体右移 1 格, 形心落在圆心上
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
                properties: {
                  className:
                    'flex size-14 items-center justify-center rounded-full bg-white/15 transition-colors group-hover:bg-white/25'
                },
                children: [
                  {
                    type: 'element',
                    tagName: 'svg',
                    properties: {
                      'aria-hidden': 'true',
                      fill: 'currentColor',
                      height: 28,
                      viewBox: '-1 0 18 18',
                      width: 28
                    },
                    children: [
                      {
                        type: 'element',
                        tagName: 'path',
                        properties: {
                          d: 'm13.473 10.476-6.845 4.256a1.697 1.697 0 0 1-2.364-.547 1.77 1.77 0 0 1-.264-.93v-8.51C4 3.78 4.768 3 5.714 3c.324 0 .64.093.914.268l6.845 4.255a1.763 1.763 0 0 1 0 2.953'
                        },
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
