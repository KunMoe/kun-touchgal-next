'use client'

import Link from 'next/link'
import { ChevronLeft, ChevronRight, Edit2, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { KunImage } from '~/components/ui/Image'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow
} from '~/components/ui/Table'
import { User } from '~/components/ui/User'
import { GalleryCells } from '../_gallery/Cells'
import { GALLERY_AVATAR_SRC, GALLERY_BANNER_SRC } from './media'
import type { ReactNode } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 后台的几张表 (components/admin/*/Container.tsx 与 RenderCell.tsx) 照抄; 受控, 回调是空函数。
// 选中态是各自独立的格子, 写死 selectedKeys, 不靠点击 (点出来的对勾还要放 600ms 动画)。
// 单元格里的站点组件 (KunUser、KunTimeAgo、KunPagination、ActionButton 等) 只能用 components/ui 拼:
// 照它们渲染出来的样子写, 时间写成固定的相对时间文本
const noop = () => {}

// KunUser (components/kun/floating-card/KunUser.tsx): 调用点的 avatarProps 只带 src, 头像的 name / alt
// 落到它的缺省「杂鱼」。名片提示不在这里截 (user 族截过), 悬停的目标也避开这一格
const TableUser = ({
  name,
  description,
  src
}: {
  name: string
  description?: string
  src?: string
}) => (
  <User
    name={name}
    description={description}
    onClick={noop}
    onMouseEnter={noop}
    onFocus={noop}
    avatarProps={{
      name: '杂鱼',
      alt: '杂鱼',
      className:
        'transition-transform duration-200 cursor-pointer shrink-0 hover:scale-110',
      src
    }}
    className="cursor-pointer"
  />
)

// KunPagination (components/kun/Pagination.tsx) 不在编辑页码时的样子: 上一页、「页码 / 总页数」、下一页
const KunPaginationStandIn = ({
  page,
  total
}: {
  page: number
  total: number
}) => (
  <div className="flex justify-center w-full">
    <div className="inline-flex items-center gap-2 p-2 rounded-2xl">
      <KunButton
        isIconOnly
        aria-label="上一页"
        variant="light"
        color="primary"
        onPress={noop}
        isDisabled={page <= 1}
        isPending={false}
      >
        <ChevronLeft className="w-4 h-4" />
      </KunButton>

      <div className="flex items-center min-w-[90px] justify-center px-2">
        <KunButton onPress={noop} variant="bordered">
          {page} / {total}
        </KunButton>
      </div>

      <KunButton
        isIconOnly
        aria-label="下一页"
        variant="light"
        color="primary"
        onPress={noop}
        isDisabled={page >= total}
        isPending={false}
      >
        <ChevronRight className="w-4 h-4" />
      </KunButton>
    </div>
  </div>
)

// ---- 创作者申请 (components/admin/creator): columns 加渲染函数, 底部是分页 ----

const CREATOR_COLUMNS = [
  { name: '申请人', uid: 'user' },
  { name: '状态', uid: 'status' },
  { name: '时间', uid: 'created' },
  { name: '操作', uid: 'actions' }
]

type CreatorStatus = 'pending' | 'approved' | 'declined'

const CREATOR_STATUS_COLOR = {
  pending: 'warning',
  approved: 'success',
  declined: 'danger'
} as const

const CREATOR_STATUS_LABEL: Record<CreatorStatus, string> = {
  pending: '待处理',
  approved: '已通过',
  declined: '已拒绝'
}

const CREATORS: {
  id: number
  status: CreatorStatus
  name: string
  avatar?: string
  resourceCount: number
  created: string
}[] = [
  {
    id: 1,
    status: 'pending',
    name: '鲲',
    avatar: GALLERY_AVATAR_SRC,
    resourceCount: 3,
    created: '3 天前'
  },
  {
    id: 2,
    status: 'approved',
    name: '月见',
    resourceCount: 12,
    created: '2 个月前'
  },
  {
    id: 3,
    status: 'declined',
    name: '千代',
    avatar: GALLERY_AVATAR_SRC,
    resourceCount: 0,
    created: '1 年前'
  }
]

const renderCreatorCell = (
  creator: (typeof CREATORS)[number],
  columnKey: string
) => {
  switch (columnKey) {
    case 'user':
      return (
        <TableUser
          name={creator.name}
          description={`已发布 ${creator.resourceCount} 个资源`}
          src={creator.avatar}
        />
      )
    case 'status':
      return (
        <Chip
          color={CREATOR_STATUS_COLOR[creator.status]}
          variant="flat"
          size="sm"
        >
          {CREATOR_STATUS_LABEL[creator.status]}
        </Chip>
      )
    case 'created':
      return creator.created
    case 'actions':
      // 待处理的一行是 ActionButton 的两颗按钮 (它的两个确认弹窗不渲染)
      return creator.status === 'pending' ? (
        <div className="flex gap-2">
          <KunButton size="sm" color="success" onPress={noop}>
            同意该申请
          </KunButton>
          <KunButton size="sm" color="danger" onPress={noop}>
            拒绝该申请
          </KunButton>
        </div>
      ) : (
        <Chip variant="flat" color="success">
          已处理
        </Chip>
      )
    default:
      return null
  }
}

const CreatorTable = () => (
  <Table
    aria-label="创作者管理"
    bottomContent={<KunPaginationStandIn page={1} total={3} />}
  >
    <TableHeader columns={CREATOR_COLUMNS}>
      {(column) => <TableColumn key={column.uid}>{column.name}</TableColumn>}
    </TableHeader>
    <TableBody>
      {CREATORS.map((creator) => (
        <TableRow key={creator.id}>
          {(columnKey) => (
            <TableCell>
              {renderCreatorCell(creator, columnKey.toString())}
            </TableCell>
          )}
        </TableRow>
      ))}
    </TableBody>
  </Table>
)

// ---- Galgame 列表 (components/admin/galgame): items 加渲染函数, 封面是 KunImage, 标题是链接 ----

const GALGAME_COLUMNS = [
  { name: '封面', uid: 'banner' },
  { name: '标题', uid: 'name' },
  { name: '用户', uid: 'user' },
  { name: '时间', uid: 'created' }
]

const GALGAMES = [
  { id: 1, name: '千恋＊万花', user: '鲲', created: '3 天前' },
  { id: 2, name: '星空列车与白的旅行', user: '月见', created: '5 小时前' },
  { id: 3, name: '魔女的夜宴', user: '千代', created: '2 个月前' }
]

const renderGalgameCell = (
  galgame: (typeof GALGAMES)[number],
  columnKey: string
) => {
  switch (columnKey) {
    case 'banner':
      return (
        <KunImage
          alt={galgame.name}
          className="object-cover"
          width={128}
          src={GALLERY_BANNER_SRC}
          style={{ aspectRatio: '16/9' }}
        />
      )
    case 'name':
      return (
        <Link
          href={`/table?galgame=${galgame.id}`}
          className="font-medium hover:text-primary-500"
        >
          {galgame.name}
        </Link>
      )
    case 'user':
      return <TableUser name={galgame.user} src={GALLERY_AVATAR_SRC} />
    case 'created':
      return (
        <Chip size="sm" variant="light">
          {galgame.created}
        </Chip>
      )
    default:
      return null
  }
}

const GalgameTable = () => (
  <Table
    aria-label="Galgame 管理"
    bottomContent={<KunPaginationStandIn page={2} total={5} />}
  >
    <TableHeader columns={GALGAME_COLUMNS}>
      {(column) => <TableColumn key={column.uid}>{column.name}</TableColumn>}
    </TableHeader>
    <TableBody items={GALGAMES}>
      {(item) => (
        <TableRow key={item.id}>
          {(columnKey) => (
            <TableCell>
              {renderGalgameCell(item, columnKey.toString())}
            </TableCell>
          )}
        </TableRow>
      )}
    </TableBody>
  </Table>
)

// 表在框里横向溢出时滚到最右: 滚动的是第一个可横向滚动的后代 (表的外框, 两种实现的 DOM 不同, 不认类名)。
// 字体到了、表变宽之后最右端也跟着变, 所以表的尺寸每变一次就再滚到底一次
const ScrolledToEnd = ({ children }: { children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const scroller = [...(ref.current?.querySelectorAll('*') ?? [])].find(
      (el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX)
    )
    if (!scroller) return
    const toEnd = () => {
      scroller.scrollLeft = scroller.scrollWidth - scroller.clientWidth
    }
    toEnd()
    const observer = new ResizeObserver(toEnd)
    observer.observe(scroller)
    for (const child of scroller.children) observer.observe(child)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref}>{children}</div>
}

// ---- OIDC 应用 (components/admin/oidc/Container.tsx): 写死的表头, 单元格写在行里 ----

const OIDC_CLIENTS = [
  {
    id: 1,
    client_id: 'kun_a1b2c3d4e5f6',
    client_name: 'Kun Forum',
    redirect_uris: ['https://forum.example/cb'],
    scopes: ['openid', 'profile', 'email'],
    disabled: false
  },
  {
    id: 2,
    client_id: 'kun_0f9e8d7c6b5a',
    client_name: 'Kun Wiki',
    redirect_uris: ['https://wiki.example/cb', 'https://wiki.example/cb2'],
    scopes: ['openid'],
    disabled: true
  }
]

const OidcTable = ({ clients }: { clients: typeof OIDC_CLIENTS }) => (
  <Table aria-label="OIDC 应用列表">
    <TableHeader>
      <TableColumn>应用名</TableColumn>
      <TableColumn>Client ID</TableColumn>
      <TableColumn>回调地址</TableColumn>
      <TableColumn>Scope</TableColumn>
      <TableColumn>状态</TableColumn>
      <TableColumn>操作</TableColumn>
    </TableHeader>
    <TableBody
      emptyContent="暂无 OIDC 应用, 点击右上角「新建应用」接入第一个集成"
      items={clients}
    >
      {(client) => (
        <TableRow key={client.id}>
          <TableCell>{client.client_name}</TableCell>
          <TableCell>
            <span className="font-mono text-xs">{client.client_id}</span>
          </TableCell>
          <TableCell>
            <span className="text-xs text-default-600">
              {client.redirect_uris.length} 个
            </span>
          </TableCell>
          <TableCell>
            <div className="flex flex-wrap gap-1">
              {client.scopes.map((scope) => (
                <Chip key={scope} size="sm" variant="flat">
                  {scope}
                </Chip>
              ))}
            </div>
          </TableCell>
          <TableCell>
            <Chip
              size="sm"
              variant="flat"
              color={client.disabled ? 'danger' : 'success'}
            >
              {client.disabled ? '已禁用' : '启用中'}
            </Chip>
          </TableCell>
          <TableCell>
            <div className="flex gap-2">
              <KunButton size="sm" variant="flat" onPress={noop}>
                凭据
              </KunButton>
              <KunButton size="sm" variant="flat" onPress={noop}>
                编辑
              </KunButton>
              <KunButton size="sm" variant="flat" color="danger" onPress={noop}>
                删除
              </KunButton>
            </div>
          </TableCell>
        </TableRow>
      )}
    </TableBody>
  </Table>
)

// ---- 资源管理 (components/admin/resource): 多选, 列表头加选择列 ----

const RESOURCE_COLUMNS = [
  { name: '资源标题', id: 'name' },
  { name: '用户', id: 'user' },
  { name: '创建时间', id: 'created' },
  { name: '资源类别', id: 'section' },
  { name: '所属游戏', id: 'patchName' },
  { name: '状态', id: 'status' },
  { name: '操作', id: 'actions' }
]

// 资源状态的文案与颜色 (调用点按 constants/contentStatus.ts 的 resource 一族取): 正常、隐藏、待初次审核、待审核。
// 行里直接放这一项, 不写状态码 (lint 的 inv-status-01)
const RESOURCE_STATUS = {
  normal: { label: '正常', color: 'success' },
  hidden: { label: '隐藏', color: 'danger' },
  pendingFirst: { label: '待初次审核', color: 'default' },
  pending: { label: '待审核', color: 'warning' }
} as const

const RESOURCES = [
  {
    id: 1,
    name: '千恋＊万花 汉化硬盘版',
    user: '鲲',
    created: '3 天前',
    section: 'galgame',
    patchName: '千恋＊万花',
    status: RESOURCE_STATUS.normal
  },
  {
    id: 2,
    name: '中文补丁 v1.2',
    user: '月见',
    created: '5 小时前',
    section: 'patch',
    patchName: '星空列车与白的旅行',
    status: RESOURCE_STATUS.pending
  },
  {
    id: 3,
    name: '官方原版',
    user: '千代',
    created: '2 个月前',
    section: 'galgame',
    patchName: '魔女的夜宴',
    status: RESOURCE_STATUS.pendingFirst
  },
  {
    id: 4,
    name: '存档',
    user: '鲲',
    created: '1 年前',
    section: 'patch',
    patchName: '千恋＊万花',
    status: RESOURCE_STATUS.hidden
  }
]

const renderResourceCell = (
  resource: (typeof RESOURCES)[number],
  columnKey: string
) => {
  switch (columnKey) {
    case 'name':
      return <span className="font-medium">{resource.name}</span>
    case 'section': {
      const isPatch = resource.section === 'patch'
      return (
        <Chip color={isPatch ? 'secondary' : 'primary'} variant="flat">
          {isPatch ? '补丁' : '资源'}
        </Chip>
      )
    }
    case 'patchName':
      return (
        <Link
          href={`/table?resource=${resource.id}`}
          className="font-medium hover:text-primary-500"
        >
          {resource.patchName}
        </Link>
      )
    case 'user':
      return <TableUser name={resource.user} src={GALLERY_AVATAR_SRC} />
    case 'created':
      return (
        <Chip size="sm" variant="light">
          {resource.created}
        </Chip>
      )
    case 'status':
      return (
        <Chip color={resource.status.color} variant="flat">
          {resource.status.label}
        </Chip>
      )
    case 'actions':
      // ResourceEdit 的两颗图标按钮 (它的弹窗不渲染)
      return (
        <div className="flex gap-2">
          <KunButton
            isIconOnly
            aria-label="编辑资源"
            size="sm"
            variant="light"
            onPress={noop}
          >
            <Edit2 size={16} />
          </KunButton>
          <KunButton
            isIconOnly
            aria-label="删除资源"
            size="sm"
            variant="light"
            color="danger"
            onPress={noop}
          >
            <Trash2 size={16} />
          </KunButton>
        </div>
      )
    default:
      return null
  }
}

const ResourceTable = ({ selected }: { selected: readonly string[] }) => (
  <Table
    aria-label="资源管理列表"
    selectionMode="multiple"
    selectedKeys={new Set(selected)}
    onSelectionChange={noop}
    bottomContent={<KunPaginationStandIn page={1} total={2} />}
  >
    <TableHeader columns={RESOURCE_COLUMNS}>
      {(column) => <TableColumn key={column.id}>{column.name}</TableColumn>}
    </TableHeader>
    <TableBody>
      {RESOURCES.map((item) => (
        <TableRow key={item.id}>
          {RESOURCE_COLUMNS.map((column) => (
            <TableCell key={column.id}>
              {renderResourceCell(item, column.id)}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  </Table>
)

// 悬停 / 按下对着某一行里没有可交互内容的一格: 创作者表的状态格; 资源表的标题格 (选择列后面第一格,
// 表横向溢出时也在框里)
const rowCell = (row: number, column: number) =>
  `tbody > tr:nth-child(${row}) > :nth-child(${column})`

const CASES: GalleryCase[] = [
  // Tab 落在第一行 (行上画焦点框); 悬停一行 (不可选的表没有底色)
  {
    id: 't-static',
    states: ['hover', 'focus'],
    target: rowCell(1, 2),
    node: <CreatorTable />
  },
  // Tab 之后再按 →: 焦点进这一行的第一格 (行头)。格子按 focusMode child 把焦点交给里面第一个能聚焦的元素,
  // 这里是 User (tabIndex -1, 自己不画焦点框); 站点上那里是 KunUser, 聚焦还会打开名片提示, 这里不截
  {
    id: 't-static-right',
    states: ['focus'],
    keys: ['ArrowRight'],
    node: <CreatorTable />
  },
  // Tab、→ 之后再按 End: 焦点到这一行的最后一格 (操作), 落在里面的第一颗按钮上。
  // 焦点在行上时按 End 是跳到最后一行, 与第一行的焦点框是同一种样子, 不另截
  {
    id: 't-static-end',
    states: ['focus'],
    keys: ['ArrowRight', 'End'],
    node: <CreatorTable />
  },
  // Galgame 表 (封面 KunImage、标题链接): 四列在 360 里挤得下, 不横向滚动; 放得开的样子见 table-wide
  { id: 't-wide', node: <GalgameTable /> },
  // OIDC 表比框宽, 框横向滚动 (操作列在框外): 滚动起点与滚到最右
  { id: 't-oidc', node: <OidcTable clients={OIDC_CLIENTS} /> },
  {
    id: 't-oidc-end',
    node: (
      <ScrolledToEnd>
        <OidcTable clients={OIDC_CLIENTS} />
      </ScrolledToEnd>
    )
  },
  // 没有行: 显示 emptyContent, Tab 落在表本身
  { id: 't-empty', states: ['focus'], node: <OidcTable clients={[]} /> },
  // 多选: 没选中 (悬停 / 按住第一行, Tab 落在第一行)
  {
    id: 't-select-none',
    states: ['hover', 'press', 'focus'],
    target: rowCell(1, 2),
    node: <ResourceTable selected={[]} />
  },
  // 选中第二行: 悬停选中的那一行
  {
    id: 't-select-one',
    states: ['hover'],
    target: rowCell(2, 2),
    node: <ResourceTable selected={['2']} />
  },
  // 选中一部分 (表头的勾选框是横杠) 与全选 (表头勾上)
  { id: 't-select-partial', node: <ResourceTable selected={['2', '3']} /> },
  {
    id: 't-select-all',
    node: <ResourceTable selected={['1', '2', '3', '4']} />
  },
  // Tab 落在第一行, 再按 → 到这一行的勾选框
  {
    id: 't-select-checkbox',
    states: ['focus'],
    keys: ['ArrowRight'],
    node: <ResourceTable selected={[]} />
  }
]

const cases = CASES.map((item) => ({ width: 360, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'admin', title: '后台的表', cases }
]

export const TableFamily = () => <GalleryCells family="table" groups={GROUPS} />

// 宽屏下的 Galgame 表: 各列放得开, 封面是调用点写的 128 宽 (360 宽的格子里封面被挤小)。
// 另起一页, 只在 1280 视口下截 (390 视口里放不下这么宽的格子)
const WIDE_GROUPS: readonly GalleryGroup[] = [
  {
    key: 'admin',
    title: '后台的表 (宽屏)',
    cases: [{ id: 't-wide-full', width: 900, node: <GalgameTable /> }]
  }
]

export const TableWideFamily = () => (
  <GalleryCells
    family="table-wide"
    groups={WIDE_GROUPS}
    viewports={['1280x900']}
  />
)
