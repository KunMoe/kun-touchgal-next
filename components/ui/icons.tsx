import { v2LinkAnchorClasses } from './v2/link.gen'

// v2 组件里自带的三个图标, 逐字抄自 @heroui/shared-icons (CloseFilledIcon、LinkIcon) 与
// @heroui/avatar 的 avatar-icon: 换掉 HeroUI 之后 Chip 的关闭钮与 Input 的清除钮、Link 的外链图标、
// Avatar 的缺省头像还要画出同样的 SVG。纯元素, 服务端组件可以直接渲染, 不需要 'use client'

export const CloseFilledIcon = () => (
  <svg
    aria-hidden="true"
    focusable="false"
    height="1em"
    role="presentation"
    viewBox="0 0 24 24"
    width="1em"
  >
    <path
      d="M12 2a10 10 0 1010 10A10.016 10.016 0 0012 2zm3.36 12.3a.754.754 0 010 1.06.748.748 0 01-1.06 0l-2.3-2.3-2.3 2.3a.748.748 0 01-1.06 0 .754.754 0 010-1.06l2.3-2.3-2.3-2.3A.75.75 0 019.7 8.64l2.3 2.3 2.3-2.3a.75.75 0 011.06 1.06l-2.3 2.3z"
      fill="currentColor"
    />
  </svg>
)

// 类名是 v2 Link 给锚点图标的固定类 (linkAnchorClasses)
export const LinkIcon = () => (
  <svg
    aria-hidden="true"
    className={v2LinkAnchorClasses}
    fill="none"
    focusable="false"
    height="1em"
    shapeRendering="geometricPrecision"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="1.5"
    viewBox="0 0 24 24"
    width="1em"
  >
    <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
    <path d="M15 3h6v6" />
    <path d="M10 14L21 3" />
  </svg>
)

export const AvatarIcon = () => (
  <svg
    aria-hidden="true"
    fill="none"
    height="80%"
    role="presentation"
    viewBox="0 0 24 24"
    width="80%"
  >
    <path
      d="M12 2C9.38 2 7.25 4.13 7.25 6.75C7.25 9.32 9.26 11.4 11.88 11.49C11.96 11.48 12.04 11.48 12.1 11.49C12.12 11.49 12.13 11.49 12.15 11.49C12.16 11.49 12.16 11.49 12.17 11.49C14.73 11.4 16.74 9.32 16.75 6.75C16.75 4.13 14.62 2 12 2Z"
      fill="currentColor"
    />
    <path
      d="M17.0809 14.1489C14.2909 12.2889 9.74094 12.2889 6.93094 14.1489C5.66094 14.9989 4.96094 16.1489 4.96094 17.3789C4.96094 18.6089 5.66094 19.7489 6.92094 20.5889C8.32094 21.5289 10.1609 21.9989 12.0009 21.9989C13.8409 21.9989 15.6809 21.5289 17.0809 20.5889C18.3409 19.7389 19.0409 18.5989 19.0409 17.3589C19.0309 16.1289 18.3409 14.9889 17.0809 14.1489Z"
      fill="currentColor"
    />
  </svg>
)
