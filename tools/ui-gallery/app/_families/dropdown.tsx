'use client'

import {
  CalendarCheck,
  ChevronDown,
  CircleHelp,
  Eye,
  EyeOff,
  Lollipop,
  LogOut,
  MoreHorizontal,
  MoreVertical,
  Pencil,
  Settings,
  Sparkles,
  Trash2,
  TriangleAlert,
  UserRound
} from 'lucide-react'
import { Avatar } from '~/components/ui/Avatar'
import { KunButton } from '~/components/ui/Button'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import { GalleryCells } from '../_gallery/Cells'
import { GALLERY_AVATAR_SRC } from './media'
import type { ReactNode } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 菜单打开之后的样子。触发器一律是 KunButton (头像菜单是 as="button" 的 Avatar): 重建之后的
// DropdownTrigger 认的就是它, 这一页在两棵树上原样可用。
// open: Tab 到触发器、按 ArrowDown 用键盘打开 (焦点落在已选行或第一行, 有键盘焦点环), openKeys 接着把焦点往下移;
// click: 鼠标打开 (按下即打开, 焦点在已选行或菜单本身, 没有焦点环);
// overlay-hover: 鼠标打开之后悬停在 overlayTarget 那一行上。
// 菜单项按角色与文字找 ([role^="menuitem"] 也认单选菜单的 menuitemradio)

const noop = () => {}

// 与 utils/galgameFilter.ts 的 GALGAME_SORT_FIELDS / GALGAME_SORT_FIELD_LABEL 相同
const GALGAME_SORT: readonly (readonly [string, string])[] = [
  ['resource_update_time', '资源更新时间'],
  ['created', '游戏创建时间'],
  ['released', '发售时间'],
  ['rating', '评分'],
  ['view', '浏览量'],
  ['download', '下载量'],
  ['favorite', '收藏量']
]

// constants/email/whitelist.ts 的 KUN_EMAIL_DOMAIN_WHITELIST (注册页默认选第一个)
const EMAIL_DOMAINS = [
  'qq.com',
  'vip.qq.com',
  'foxmail.com',
  '163.com',
  '126.com',
  'yeah.net',
  'vip.163.com',
  'sina.com',
  'sina.cn',
  'sohu.com',
  'aliyun.com',
  '139.com',
  '189.cn',
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'yahoo.com',
  'proton.me',
  'pm.me',
  'protonmail.com',
  'yandex.com',
  'zoho.com'
]

// components/galgame/FilterBar.tsx 的排序菜单: 单选, 已选「浏览量」(不是第一行, 看得出打开时焦点落在已选行)
const galgameSort = (
  <Dropdown>
    <DropdownTrigger>
      <KunButton
        variant="flat"
        className="w-full justify-between text-sm"
        endContent={<ChevronDown className="size-4" />}
      >
        浏览量
      </KunButton>
    </DropdownTrigger>
    <DropdownMenu
      aria-label="排序选项"
      selectedKeys={new Set(['view'])}
      onAction={noop}
      selectionMode="single"
      className="min-w-[200px]"
    >
      {GALGAME_SORT.map(([key, label]) => (
        <DropdownItem key={key} className="text-default-700">
          {label}
        </DropdownItem>
      ))}
    </DropdownMenu>
  </Dropdown>
)

// components/resource/FilterBar.tsx 的排序菜单: 没有选中项 (键盘打开聚焦第一行, 鼠标打开聚焦菜单本身)
const resourceSort = (
  <Dropdown>
    <DropdownTrigger>
      <KunButton
        variant="flat"
        className="transition-colors bg-content2/50 hover:bg-content2"
        endContent={<ChevronDown className="size-4" />}
        radius="lg"
      >
        创建时间
      </KunButton>
    </DropdownTrigger>
    <DropdownMenu
      aria-label="排序选项"
      onAction={noop}
      className="min-w-[120px]"
    >
      <DropdownItem key="created" className="text-default-700">
        创建时间
      </DropdownItem>
      <DropdownItem key="download" className="text-default-700">
        下载数
      </DropdownItem>
      <DropdownItem key="like" className="text-default-700">
        点赞数
      </DropdownItem>
    </DropdownMenu>
  </Dropdown>
)

// components/register/Register.tsx 的邮箱域名: 25 项, 菜单 max-h-72 内滚动
const emailDomain = (
  <Dropdown>
    <DropdownTrigger>
      <KunButton
        variant="bordered"
        className="w-40 h-14 shrink-0 justify-between text-base font-normal text-foreground"
        endContent={<ChevronDown className="size-4 text-default-500" />}
      >
        @qq.com
      </KunButton>
    </DropdownTrigger>
    <DropdownMenu
      aria-label="邮箱域名"
      selectionMode="single"
      selectedKeys={new Set(['qq.com'])}
      disallowEmptySelection
      onSelectionChange={noop}
      className="max-h-72 overflow-y-auto"
    >
      {EMAIL_DOMAINS.map((domain) => (
        <DropdownItem key={domain}>@{domain}</DropdownItem>
      ))}
    </DropdownMenu>
  </Dropdown>
)

// components/patch/comment/CommentDropdown.tsx (自己的评论: 举报那一行禁用)
const commentActions = (
  <Dropdown>
    <DropdownTrigger>
      <KunButton
        variant="light"
        isIconOnly
        aria-label="Galgame 评论操作"
        className="text-default-400"
      >
        <MoreHorizontal className="size-4" />
      </KunButton>
    </DropdownTrigger>
    <DropdownMenu aria-label="Comment actions" disabledKeys={['report']}>
      <DropdownItem
        key="edit"
        color="default"
        startContent={<Pencil className="size-4" />}
        onPress={noop}
      >
        编辑评论
      </DropdownItem>
      <DropdownItem
        key="delete"
        className="text-danger"
        color="danger"
        startContent={<Trash2 className="size-4" />}
        onPress={noop}
      >
        删除评论
      </DropdownItem>
      <DropdownItem
        key="report"
        startContent={<TriangleAlert className="size-4" />}
        onPress={noop}
      >
        举报评论
      </DropdownItem>
    </DropdownMenu>
  </Dropdown>
)

// components/admin/comment/CommentEdit.tsx (与 admin/rating/RatingEdit.tsx 同形): 警告色与危险色的行
const adminActions = (
  <Dropdown>
    <DropdownTrigger>
      <KunButton isIconOnly aria-label="评论操作菜单" size="sm" variant="light">
        <MoreVertical size={16} />
      </KunButton>
    </DropdownTrigger>
    <DropdownMenu>
      <DropdownItem key="edit" onPress={noop}>
        编辑
      </DropdownItem>
      <DropdownItem
        key="hide"
        className="text-warning"
        color="warning"
        onPress={noop}
      >
        隐藏
      </DropdownItem>
      <DropdownItem
        key="delete"
        className="text-danger"
        color="danger"
        onPress={noop}
      >
        删除
      </DropdownItem>
    </DropdownMenu>
  </Dropdown>
)

// components/admin/resource/Container.tsx 的批量修改状态: 小号警告色触发器, 14px 的行首图标
const batchStatus = (
  <Dropdown>
    <DropdownTrigger>
      <KunButton
        color="warning"
        variant="flat"
        size="sm"
        endContent={<ChevronDown size={14} />}
      >
        修改状态 (3)
      </KunButton>
    </DropdownTrigger>
    <DropdownMenu aria-label="批量修改资源状态" onAction={noop}>
      <DropdownItem key="hidden" startContent={<EyeOff size={14} />}>
        隐藏
      </DropdownItem>
      <DropdownItem key="public" startContent={<Eye size={14} />}>
        恢复
      </DropdownItem>
    </DropdownMenu>
  </Dropdown>
)

// components/kun/top-bar/UserDropdown.tsx 的头像菜单 (bottom-end, 不锁滚动)。
// 「网站内容显示」那一行 (嵌套的 NSFW 下拉) 不放: 它要换成原生子菜单, 两棵树上不是同一个东西。
// v2 调用点上的 isDismissable={false} 也不写: 它只管点外面关不关 (配合嵌套下拉手工收放), 不影响画面,
// 换完的 Dropdown 不收这个属性
const avatarMenu = (checkedIn: boolean) => (
  <div className="flex justify-end">
    <Dropdown placement="bottom-end" shouldBlockScroll={false}>
      <DropdownTrigger>
        <Avatar
          isBordered
          as="button"
          className="transition-transform shrink-0"
          color="secondary"
          name="鲲"
          size="sm"
          src={GALLERY_AVATAR_SRC}
          showFallback
        />
      </DropdownTrigger>
      <DropdownMenu
        aria-label="Profile Actions"
        disabledKeys={checkedIn ? ['check'] : []}
      >
        <DropdownItem
          isReadOnly
          key="username"
          textValue="用户名"
          className="cursor-default data-[hover=true]:bg-background"
        >
          <p className="font-semibold">鲲</p>
        </DropdownItem>
        <DropdownItem
          isReadOnly
          textValue="萌萌点"
          key="moemoepoint"
          className="cursor-default data-[hover=true]:bg-background"
          startContent={<Lollipop className="size-4" />}
          endContent={520}
        >
          萌萌点
        </DropdownItem>
        <DropdownItem
          key="profile"
          href="/user/1/comment"
          startContent={<UserRound className="size-4" />}
        >
          用户主页
        </DropdownItem>
        <DropdownItem
          key="settings"
          onPress={noop}
          startContent={<Settings className="size-4" />}
        >
          信息设置
        </DropdownItem>
        <DropdownItem
          key="help_and_feedback"
          onPress={noop}
          startContent={<CircleHelp className="size-4" />}
        >
          帮助与反馈
        </DropdownItem>
        <DropdownItem
          key="logout"
          color="danger"
          startContent={<LogOut className="size-4" />}
          onPress={noop}
        >
          退出登录
        </DropdownItem>
        <DropdownItem
          key="check"
          textValue="今日签到"
          color="secondary"
          startContent={<CalendarCheck className="size-4" />}
          endContent={
            checkedIn ? (
              <span className="text-xs">签到过啦</span>
            ) : (
              <Sparkles className="size-5 text-secondary-500" />
            )
          }
          onPress={noop}
        >
          今日签到
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  </div>
)

const MENU_ITEM = '[role^="menuitem"]'

// 触发器在格子里居中, 往两边展开的菜单不伸出格子 (格子的 height 留出菜单的高度)
const centered = (node: ReactNode) => (
  <div className="flex justify-center">{node}</div>
)

const sort: GalleryCase[] = [
  {
    id: 'galgame-sort-selected',
    node: centered(galgameSort),
    width: 240,
    height: 356,
    states: ['open', 'click', 'overlay-hover'],
    overlayTarget: `${MENU_ITEM}|发售时间`
  },
  {
    id: 'resource-sort-no-selection',
    node: centered(resourceSort),
    width: 220,
    height: 220,
    states: ['open', 'click']
  },
  {
    id: 'email-domain-long',
    node: centered(emailDomain),
    width: 220,
    height: 400,
    states: ['open', 'click']
  }
]

const actions: GalleryCase[] = [
  {
    // 键盘焦点移到危险色的「删除评论」; 鼠标悬停在 color="default" 的「编辑评论」上
    id: 'comment-icon-disabled-row',
    node: centered(commentActions),
    width: 220,
    height: 220,
    states: ['open', 'overlay-hover'],
    openKeys: ['ArrowDown', 'ArrowDown'],
    overlayTarget: `${MENU_ITEM}|编辑评论`
  },
  {
    // 键盘焦点移到警告色的「隐藏」; 鼠标悬停在危险色的「删除」上
    id: 'admin-warning-danger',
    node: centered(adminActions),
    width: 220,
    height: 212,
    states: ['open', 'overlay-hover'],
    openKeys: ['ArrowDown', 'ArrowDown'],
    overlayTarget: `${MENU_ITEM}|删除`
  },
  {
    id: 'batch-status-icons',
    node: centered(batchStatus),
    width: 220,
    height: 180,
    states: ['open']
  }
]

const avatar: GalleryCase[] = [
  {
    // 已签到: 签到那一行禁用; 鼠标悬停在危险色的「退出登录」上
    id: 'checked-in-bottom-end',
    node: avatarMenu(true),
    width: 280,
    height: 350,
    states: ['open', 'click', 'overlay-hover'],
    overlayTarget: `${MENU_ITEM}|退出登录`
  },
  {
    // 没签到: 签到那一行可用 (color="secondary"), 鼠标悬停在它上面
    id: 'not-checked-in-bottom-end',
    node: avatarMenu(false),
    width: 280,
    height: 350,
    states: ['overlay-hover'],
    overlayTarget: `${MENU_ITEM}|今日签到`
  }
]

// 菜单在进场动画途中量位置: 每格都在停稳之后重新定位一次再截 (Cells.tsx 的 remeasure)
const remeasured = (cases: readonly GalleryCase[]) =>
  cases.map((item) => ({ ...item, remeasure: true }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'sort', title: '排序与选值菜单 (单选)', cases: remeasured(sort) },
  {
    key: 'actions',
    title: '操作菜单 (图标、禁用行、危险色)',
    cases: remeasured(actions)
  },
  { key: 'avatar', title: '头像菜单 (bottom-end)', cases: remeasured(avatar) }
]

export const DropdownFamily = () => (
  <GalleryCells family="dropdown" groups={GROUPS} />
)
