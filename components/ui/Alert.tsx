import { v2Slots } from './v2/engine'
import { v2Alert } from './v2/alert.gen'
import { InfoCircleIcon, WarningIcon } from './icons'
import type { ReactNode } from 'react'

// v2 Alert (use-alert.ts / alert.tsx) 换成普通元素 + 冻结的 v2 类名表。不带 'use client': 调用点都
// 不能关闭 (没有 isClosable / onClose), 可见状态恒为真, 没有要 hook 的东西, 服务端组件可以直接渲染。
// 只收调用点用到的属性: color 与 variant 必填且只有用到的取值 (v2 的默认 default / flat 没有调用点),
// 标题与描述是字符串; 图标、首尾内容、关闭钮、classNames 一律不收, 写了编译不过
export interface AlertProps {
  color: 'secondary' | 'warning'
  variant: 'faded'
  title: string
  description: string
  children?: ReactNode
}

// v2 的 iconMap: secondary 与 primary 共用信息图标
const ICONS = { secondary: InfoCircleIcon, warning: WarningIcon } as const

// v2 的 isEmpty (@heroui/shared-utils): null / undefined / '' / 空数组 / 没有键的对象算空, false 与 0
// 不算 (LossyNotice 的 children 是 `条件 && <ul>`, 为假时照 v2 仍算有内容)
const isEmpty = (value: unknown) => {
  if (Array.isArray(value)) {
    return value.length === 0
  }
  if (value !== null && typeof value === 'object') {
    return Object.keys(value).length === 0
  }
  return value === undefined || value === null || value === ''
}

export const Alert = ({
  color,
  variant,
  title,
  description,
  children
}: AlertProps) => {
  const slots = v2Slots(v2Alert, {
    color,
    variant,
    hasContent: !isEmpty(description) || !isEmpty(children)
  })
  const Icon = ICONS[color]
  const hasTitle = !isEmpty(title)
  const hasDescription = !isEmpty(description)

  // 属性的先后照 v2 (服务端标记逐字可比)。根元素上的 title 属性也照 v2: 它把 title 当成 DOM 属性
  // 一并透传到根元素 (filterDOMProps 的白名单里有 title), 悬停整条提示会出浏览器原生的提示框
  return (
    <div
      role="alert"
      data-visible="true"
      data-has-title={hasTitle ? 'true' : undefined}
      data-has-description={hasDescription ? 'true' : undefined}
      title={title}
      className={slots.base}
    >
      <div className={slots.iconWrapper}>
        <Icon className={slots.alertIcon} />
      </div>
      <div className={slots.mainWrapper}>
        {hasTitle && <div className={slots.title}>{title}</div>}
        {hasDescription && (
          <div className={slots.description}>{description}</div>
        )}
        {children}
      </div>
    </div>
  )
}
