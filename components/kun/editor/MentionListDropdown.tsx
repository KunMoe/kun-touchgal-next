'use client'

import { KunMentionUserList } from '~/components/kun/MentionUserList'
import { cn } from '~/utils/cn'

interface Props {
  isPending: boolean
  users: KunUser[]
  style: React.CSSProperties
  onSelect: (user: KunUser) => void
}

export const MentionListDropdown = ({
  isPending,
  users,
  style,
  onSelect
}: Props) => {
  return (
    <div
      style={style}
      // 按在下拉里不让 textarea 失焦: 触摸与手写笔要等 click 才选中 (鼠标按下就选中), 失焦会先把
      // 下拉关掉, 这次点击就落空了。要用捕获阶段: 选项 (react-aria) 的 mousedown 会停止冒泡
      onMouseDownCapture={(event) => event.preventDefault()}
      className={cn(
        'fixed z-50',
        'w-full px-1 py-2 shadow max-w-64 bg-background border rounded-lg border-default-200 dark:border-default-100'
      )}
    >
      <KunMentionUserList
        isPending={isPending}
        users={users}
        onSelect={onSelect}
      />
    </div>
  )
}
