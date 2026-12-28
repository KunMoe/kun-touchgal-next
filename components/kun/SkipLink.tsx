'use client'

import type { MouseEvent } from 'react'
import { kunParkFocus } from '~/utils/kunParkFocus'

// 按下后自己移焦点、不走锚点跳转: 浏览器给锚点跳转建的历史条目不带 Next 的状态, 从别的页面后退
// 回到它时 Next 不处理, 地址变了内容还停在原来那页。href 留给水合之前与没有脚本的时候
const skipToMain = (event: MouseEvent<HTMLAnchorElement>) => {
  const main = document.getElementById('kun-main')
  if (!main) {
    return
  }
  event.preventDefault()
  // 正文开头总在首屏里 (上面只有顶栏与面包屑), 回到页首就看得见
  window.scrollTo(0, 0)
  kunParkFocus(main)
}

// 页面上第一个可聚焦的元素, 平时看不见, 键盘聚焦时浮在顶栏 (z-40) 之上。目标是 app/layout.tsx 的 main
// top-0 left-0 不能省: sr-only 是绝对定位, 不写位置就停在根容器 (flex 居中) 的正中, 又被浏览器选作
// 滚动锚点, 内容把页面撑高多少, 滚动位置就跟着多走一半 (作品页切标签后跳走)
export const KunSkipLink = () => (
  <a
    href="#kun-main"
    onClick={skipToMain}
    className="sr-only top-0 left-0 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground"
  >
    跳到正文
  </a>
)
