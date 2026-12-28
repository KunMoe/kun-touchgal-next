'use client'

import { Chip } from '~/components/ui/Chip'
import Link from 'next/link'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { ResourceEdit } from './ResourceEdit'
import { AdminResourceName } from '../ResourceName'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import { isKunEnterKey } from '~/utils/kunKeyboard'
import type { KeyboardEvent, MouseEvent } from 'react'
import type { AdminResource } from '~/types/api/admin'
import type { GameResource } from '~/types/api/game'
import { contentPhase, contentStatusLabel } from '~/constants/contentStatus'
import type { ContentPhase } from '~/constants/contentStatus'

const RESOURCE_PHASE_COLOR: Record<
  ContentPhase,
  'success' | 'danger' | 'warning' | 'default'
> = {
  public: 'success',
  hidden: 'danger',
  pending: 'warning',
  awaitingApproval: 'default'
}

// 这张表的行可以多选, 回车会切换勾选。链接在新标签页打开, 列表还留着: 不拦的话, 回车打开链接的
// 同时把这一行也勾上, 会被之后的批量删除带走。两个事件都要拦: 只拦 keydown, react-aria 会把
// 随后的 click 当成读屏的虚拟点击, 照样切换。鼠标与触屏点链接它自己会放过; 空格照旧只管勾选
const ROW_LINK_PROPS = {
  onKeyDown: (event: KeyboardEvent) => {
    if (isKunEnterKey(event)) {
      event.stopPropagation()
    }
  },
  onClick: (event: MouseEvent) => event.stopPropagation()
}

interface RenderActions {
  onUpdated: (resource: GameResource) => void
  onDeleted: (resourceId: number) => void
}

export const RenderCell = (
  resource: AdminResource,
  columnKey: string,
  actions?: RenderActions
) => {
  switch (columnKey) {
    case 'name':
      return (
        <span className="font-medium">
          <AdminResourceName resource={resource} linkProps={ROW_LINK_PROPS} />
        </span>
      )
    case 'section': {
      const isPatch = resource.section === 'patch'
      return (
        <Chip color={isPatch ? 'secondary' : 'primary'} variant="flat">
          {isPatch ? '补丁' : '资源'}
        </Chip>
      )
    }
    case 'gameName':
      return (
        <Link
          {...ROW_LINK_PROPS}
          href={`/${resource.uniqueId}`}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="font-medium hover:text-primary-500"
        >
          {resource.gameName}
        </Link>
      )
    case 'user':
      return (
        // 点到的是链接里的头像或名字, 不是 <a> 本身: react-aria 只看被点的元素自己能不能 Tab 到, 认不出
        // 这是链接, 鼠标一按下就勾选, 所以这一列连 pointerdown 也拦。w-fit: 链接右边的空白照旧能勾选
        <div
          role="presentation"
          className="w-fit"
          onPointerDown={(event) => event.stopPropagation()}
          {...ROW_LINK_PROPS}
        >
          <KunUser
            user={resource.user}
            userProps={{
              name: resource.user.name,
              avatarProps: {
                src: resource.user.avatar
              }
            }}
          />
        </div>
      )
    case 'created':
      return (
        <Chip size="sm" variant="light">
          <KunTimeAgo date={resource.created} />
        </Chip>
      )
    case 'status': {
      const color =
        RESOURCE_PHASE_COLOR[contentPhase('resource', resource.status)]
      return (
        <Chip color={color} variant="flat">
          {contentStatusLabel('resource', resource.status)}
        </Chip>
      )
    }
    case 'actions':
      return (
        <ResourceEdit
          initialResource={resource}
          onUpdated={actions?.onUpdated}
          onDeleted={actions?.onDeleted}
        />
      )
    default:
      return (
        <Chip color="primary" variant="flat">
          未知
        </Chip>
      )
  }
}
