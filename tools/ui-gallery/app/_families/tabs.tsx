'use client'

import Link from 'next/link'
import { Code, Edit, Eye, Mail } from 'lucide-react'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { Tab, Tabs } from '~/components/ui/Tabs'
import { User } from '~/components/ui/User'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import { GALLERY_AVATAR_SRC, GALLERY_LOGO_SRC } from './media'
import type { ReactNode } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

// 面板里的东西 (邮件 iframe、代码编辑器、游戏信息、资源卡片) 不是要看的组件, 换成定高的占位块;
// 包着它们的那几层 (mt-4、space-y-6、Card) 照抄, 面板与标签栏的间距才是真实的
const Placeholder = ({
  height,
  children
}: {
  height: number
  children: ReactNode
}) => (
  <div className="p-4 text-sm rounded-lg bg-default-50" style={{ height }}>
    {children}
  </div>
)

// 后台邮件预览 (components/admin/email/EmailPreview.tsx): 不受控, 标题是图标加文字, 放在 space-y-4 的
// CardBody 里 (Tabs 与面板是 CardBody 的两个子元素, 面板前面的间距由 space-y-4 给)
const EmailTabs = () => (
  <Card>
    <CardBody className="space-y-4">
      <div className="flex items-center gap-2 text-default-500">
        <Mail className="w-4 h-4" />
        <h3 className="text-sm font-medium">邮件预览</h3>
      </div>

      <Tabs aria-label="预览选项">
        <Tab
          key="preview"
          title={
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4" />
              <span>实时预览</span>
            </div>
          }
        >
          <div className="mt-4">
            <Placeholder height={120}>邮件正文 (站点上是 iframe)</Placeholder>
          </div>
        </Tab>
        <Tab
          key="source"
          title={
            <div className="flex items-center gap-2">
              <Code className="w-4 h-4" />
              <span>源代码</span>
            </div>
          }
        >
          <pre className="p-4 mt-4 overflow-auto text-sm rounded-lg bg-default-50">
            {'<p>邮件正文</p>'}
          </pre>
        </Tab>
      </Tabs>
    </CardBody>
  </Card>
)

// 后台举报列表 (components/admin/report/Container.tsx): 受控, 没有面板, 没有 aria-label。
// 标题在站点上是 h1, 这里写成同样类名的 div: 对照页给 .gallery-page h1 定了字号, 会盖过 text-2xl
const ReportTabs = () => (
  <div className="space-y-6">
    <div className="text-2xl font-bold">评论举报管理</div>
    <Tabs selectedKey="pending" onSelectionChange={noop}>
      <Tab key="pending" title="未处理" />
      <Tab key="handled" title="已处理" />
    </Tabs>
  </div>
)

// 简介编辑器 (components/kun/milkdown/DualEditorProvider.tsx): underlined、lg, 只渲染选中的面板
const EditorTabs = () => (
  <Tabs
    aria-label="Editor options"
    size="lg"
    variant="underlined"
    destroyInactiveTabPanel
    selectedKey="code"
    onSelectionChange={noop}
  >
    <Tab
      key="code"
      title={
        <div className="flex items-center gap-2">
          <Code size={18} />
          <span>代码编辑</span>
        </div>
      }
    >
      <Placeholder height={120}>代码编辑器</Placeholder>
    </Tab>

    <Tab
      key="editor"
      title={
        <div className="flex items-center gap-2">
          <Edit size={18} />
          <span>编辑预览</span>
        </div>
      }
    >
      <Placeholder height={120}>可视化编辑器</Placeholder>
    </Tab>
  </Tabs>
)

// Galgame 详情页 (components/patch/header/Tabs.tsx): 撑满、保留没选中的面板, 标签的 p-0 并进面板去掉它的
// 内边距。站点上没进过的面板是 false, 这里每个面板都放占位: 保活的隐藏面板留在 DOM 里, 比对得到它们
const PatchTabs = () => (
  <div>
    <Tabs
      className="w-full my-6 overflow-hidden shadow-medium rounded-large"
      fullWidth={true}
      defaultSelectedKey="introduction"
      onSelectionChange={noop}
      selectedKey="introduction"
      destroyInactiveTabPanel={false}
    >
      <Tab key="introduction" title="游戏信息" className="p-0 min-w-20">
        <Placeholder height={120}>游戏信息</Placeholder>
      </Tab>

      <Tab key="resources" title="资源链接" className="p-0 min-w-20">
        <Placeholder height={120}>资源链接</Placeholder>
      </Tab>

      <Tab key="comments" title="讨论版" className="p-0 min-w-20">
        <Placeholder height={120}>讨论版</Placeholder>
      </Tab>

      <Tab key="rating" title="游戏评价" className="p-0 min-w-20">
        <Placeholder height={120}>游戏评价</Placeholder>
      </Tab>
    </Tabs>
  </div>
)

// 详情页里列表卡片的外框 (components/patch/resource/Tabs.tsx 的 renderResourceCard), 里面换成占位
const ResourceCard = ({ children }: { children: ReactNode }) => (
  <div className="group/resource-card cursor-pointer border p-3 rounded-2xl border-default-200 transition tap-highlight-transparent hover:border-primary-400 data-[pressed]:scale-[0.99]">
    <div className="space-y-3">{children}</div>
  </div>
)

const RESOURCE_SECTION_MAP: Record<string, string> = {
  galgame: 'Galgame 资源',
  patch: 'Galgame 补丁'
}

// 资源分区 (components/patch/resource/Tabs.tsx): mb-4, 标签 w-full, 面板是几张 Card (选中的 galgame 分区
// 有官方与社区两张)
const ResourceTabs = () => (
  <Tabs selectedKey="galgame" onSelectionChange={noop} className="mb-4">
    {['galgame', 'patch'].map((section) => (
      <Tab
        key={section}
        title={RESOURCE_SECTION_MAP[section]}
        className="w-full"
      >
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <Link href="/">
                <User
                  avatarProps={{
                    src: GALLERY_LOGO_SRC,
                    radius: 'none',
                    classNames: {
                      base: 'bg-transparent'
                    }
                  }}
                  description="TouchGal 官方提供的 Galgame 下载资源"
                  name="TouchGal 官方 (推荐下载)"
                />
              </Link>
            </CardHeader>
            <CardBody className="space-y-2 gap-3">
              <ResourceCard>官方资源</ResourceCard>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <Link target="_blank" href="https://www.moyu.moe/">
                <User
                  avatarProps={{
                    src: GALLERY_AVATAR_SRC,
                    classNames: {
                      base: 'bg-transparent'
                    }
                  }}
                  description="来自 TouchGal 用户自行发布的下载资源"
                  name="TouchGal 社区下载资源"
                />
              </Link>
            </CardHeader>
            <CardBody className="space-y-3">
              <ResourceCard>社区资源</ResourceCard>
            </CardBody>
          </Card>
        </div>
      </Tab>
    ))}
  </Tabs>
)

// 用户主页的动态分栏 (components/user/Activity.tsx): 标签是链接, 没有面板; 地址指回对照页自己
const ACTIVITY_TABS = [
  { key: 'comment', title: '评论', href: '/tabs?activity=comment' },
  { key: 'rating', title: '评价', href: '/tabs?activity=rating' },
  { key: 'favorite', title: '收藏夹', href: '/tabs?activity=favorite' },
  { key: 'resource', title: '发布资源', href: '/tabs?activity=resource' }
]

const ActivityTabs = () => (
  <Card className="w-full">
    <CardBody>
      <Tabs
        aria-label="用户活动"
        variant="underlined"
        fullWidth
        selectedKey="comment"
      >
        {ACTIVITY_TABS.map(({ key, title, href }) => (
          <Tab key={key} as={Link} title={title} href={href} />
        ))}
      </Tabs>
    </CardBody>
  </Card>
)

// 悬停 / 按下对着第一个没选中的标签; Tab 键落在选中的那个上 (标签栏里只有它在 Tab 序列里)
const UNSELECTED_TAB = '[role="tab"]:not([aria-selected="true"])'

const cases: GalleryCase[] = [
  { id: 't1-email', node: <EmailTabs /> },
  { id: 't2-report', node: <ReportTabs /> },
  { id: 't3-editor', node: <EditorTabs /> },
  // 标签栏要 352px (四个 min-w-20 的标签、三个 gap-2、p-1): 格子留 4px 内边距, 正好放下、不溢出
  { id: 't4-patch', padding: 4, node: <PatchTabs /> },
  // 详情页的标签栏放进 300px 宽的框: 四个 min-w-20 的标签放不下, 标签栏横向溢出
  {
    id: 't4n-patch-narrow',
    width: 332,
    node: <PatchTabs />
  },
  { id: 't5-resource', node: <ResourceTabs /> },
  { id: 't6-activity', node: <ActivityTabs /> }
].map((item) => ({
  width: 360,
  states: BUTTON_STATES,
  target: UNSELECTED_TAB,
  ...item
}))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'call-sites', title: '调用点', cases }
]

export const TabsFamily = () => <GalleryCells family="tabs" groups={GROUPS} />
