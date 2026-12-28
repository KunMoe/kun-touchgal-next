'use client'

import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent } from 'react'
import { KunButton } from '~/components/ui/Button'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import { User } from '~/components/ui/User'
import { Tab, Tabs } from '~/components/ui/Tabs'
import { Card, CardHeader, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { Tooltip } from '~/components/ui/Tooltip'
import { Edit, MoreHorizontal, Trash2 } from 'lucide-react'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import { ResourceInfo } from './ResourceInfo'
import { ResourceDownload } from './ResourceDownload'
import {
  RESOURCE_SECTION_MAP,
  SUPPORTED_RESOURCE_SECTION
} from '~/constants/resource'
import { KunResourceInfo } from './kun/KunResourceInfo'
import { KunResourceDownload } from './kun/KunResourceDownload'
import { KunLoading } from '~/components/kun/Loading'
import { KunNull } from '~/components/kun/Null'
import { kunFetchGet } from '~/utils/kunFetch'
import { kunScrollBehavior } from '~/utils/kunMotion'
import { useKunNextRouter } from '~/components/kun/KunRouterProvider'
import type { GameResource } from '~/types/api/game'
import type { KunMoyuRenderedResource } from '~/types/api/kun/moyu-moe'
import Link from 'next/link'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { cn } from '~/utils/cn'
import { kunCjkIndentClass } from '~/utils/kunCjkIndent'
import { getResourceView } from './resourceView'
import { LazyEditResourceDialog } from './edit/LazyEditResourceDialog'
import { isPendingStatus } from '~/constants/contentStatus'
import {
  buildResourceDetailPath,
  resolveTargetSection
} from '~/utils/game/gameLink'

type ResourceSection = (typeof SUPPORTED_RESOURCE_SECTION)[number]

// 按资源作者 (而非当前查看者) 的角色分出「官方」一栏; 缺作者的归社区
const isOfficialResource = ({ user }: GameResource) =>
  !!user && can({ uid: user.id, role: user.role }, 'resource.officialBadge')

interface Props {
  vndbId: string
  resources: GameResource[]
  setEditResource: (resources: GameResource) => void
  onOpenEdit: () => void
  onOpenDelete: () => void
  setDeleteResourceId: (resourceId: number) => void
  updateResourceLocal: (
    resourceId: number,
    partial: Partial<GameResource>
  ) => void
  targetResourceId: number | null
  targetResourceSection: ResourceSection | null
  isViewRestored: boolean
}

export const ResourceTabs = ({
  vndbId,
  resources,
  setEditResource,
  onOpenEdit,
  onOpenDelete,
  setDeleteResourceId,
  updateResourceLocal,
  targetResourceId,
  targetResourceSection,
  isViewRestored
}: Props) => {
  const router = useKunNextRouter()
  const user = useUserStore((state) => state.user)
  const [selectedSection, setSelectedSection] = useState(
    () => getResourceView().section as ResourceSection
  )
  const [highlightedResourceId, setHighlightedResourceId] = useState<
    number | null
  >(null)

  const [kunResources, setKunResources] = useState<KunMoyuRenderedResource[]>(
    []
  )
  const [kunLoading, setKunLoading] = useState(false)
  const [kunLoaded, setKunLoaded] = useState(false)
  const [kunError, setKunError] = useState<string | null>(null)
  // 深链目标只定位一次: tab 保活后目标会一直留在 props 里, 不设防的话之后每次增删改
  // 资源或切分区, 都会把用户拽回目标分区 / 目标卡片
  // 后退还原时深链目标视为已定位过, 以离开前的分区和浏览器恢复的位置为准
  const locatedSectionTargetRef = useRef<string | null>(
    isViewRestored ? `${targetResourceSection}:${targetResourceId}` : null
  )
  const scrolledResourceIdRef = useRef<number | null>(
    isViewRestored ? targetResourceId : null
  )

  useEffect(() => {
    getResourceView().section = selectedSection
  }, [selectedSection])

  useEffect(() => {
    const targetKey = `${targetResourceSection}:${targetResourceId}`
    if (locatedSectionTargetRef.current === targetKey) {
      return
    }

    // 链接里的分区只是提示: 资源改过分区之后, 存量站内信带的是旧分区。本组件在列表到齐之后
    // 才挂载 (Resource.tsx), 目标还在的话第一次运行就找得到, 不会先按提示锁住
    const section = resolveTargetSection(resources, {
      resourceId: targetResourceId,
      resourceSection: targetResourceSection
    })
    if (section) {
      locatedSectionTargetRef.current = targetKey
      setSelectedSection(section as ResourceSection)
    }
  }, [resources, targetResourceId, targetResourceSection])

  const fetchKunPatchData = async () => {
    if (!vndbId || kunLoaded) {
      return
    }

    try {
      setKunLoading(true)
      const response = await kunFetchGet('/game/moyu', { vndbId })
      // 失败 (上游出错、整站配额用完、断网) 显示原因且不算加载过, 下次切回补丁栏时重试
      if (typeof response === 'string') {
        setKunError(response)
        return
      }
      setKunError(null)
      setKunResources(response)
      setKunLoaded(true)
    } catch {
      setKunResources([])
      setKunLoaded(true)
    } finally {
      setKunLoading(false)
    }
  }

  useEffect(() => {
    if (selectedSection === 'patch') {
      fetchKunPatchData()
    }
  }, [selectedSection])

  useEffect(() => {
    if (
      !targetResourceId ||
      scrolledResourceIdRef.current === targetResourceId
    ) {
      return
    }

    const targetElement = document.getElementById(
      `resource-${targetResourceId}`
    )
    if (!targetElement) {
      return
    }

    scrolledResourceIdRef.current = targetResourceId
    targetElement.scrollIntoView({
      behavior: kunScrollBehavior(),
      block: 'center'
    })
    setHighlightedResourceId(targetResourceId)
  }, [resources, selectedSection, targetResourceId])

  // 高亮计时独立于定位 effect: 后者重跑时会提前返回, 不能靠它的 cleanup 清计时器
  useEffect(() => {
    if (highlightedResourceId === null) {
      return
    }

    const timer = window.setTimeout(() => setHighlightedResourceId(null), 3000)
    return () => window.clearTimeout(timer)
  }, [highlightedResourceId])

  const categorizedResources = SUPPORTED_RESOURCE_SECTION.reduce(
    (acc, section) => {
      acc[section] = resources.filter((r) => r.section === section)
      return acc
    },
    {} as Record<ResourceSection, GameResource[]>
  )

  // 整卡可点击进入资源详情页; 链接/按钮等交互元素的点击不触发导航。操作菜单 portal 到 body, 里面的
  // 点击 (内边距、置灰的项) 仍沿组件树冒泡到卡片, 不在卡片 DOM 里的一律不算
  // 修饰键点击交给卡内资源名链接的原生语义 (新标签页等), 不劫持当前页
  const isNavigationBlocked = (event: MouseEvent<HTMLDivElement>) =>
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    !event.currentTarget.contains(event.target as Node) ||
    !!(event.target as HTMLElement).closest('a, button, [role="button"]')

  const handleResourceCardClick = (
    event: MouseEvent<HTMLDivElement>,
    resource: GameResource
  ) => {
    if (isNavigationBlocked(event)) {
      return
    }
    // 框选文字松手时 click 会派发到共同祖先 (本卡片), 不应触发导航
    if (window.getSelection()?.toString()) {
      return
    }
    router.push(buildResourceDetailPath(resource.uniqueId, resource.id))
  }

  // 按压态直接写在卡片 DOM 上而不放 state: 放在本组件顶层时, 按下和抬起
  // 各会让当前分区的整张卡片列表重渲染一次
  const clearPressed = (event: PointerEvent<HTMLDivElement>) =>
    event.currentTarget.removeAttribute('data-pressed')

  // 编辑与删除只有作者和管理员能用, 其余访客不渲染操作菜单 (每张卡片一个, 几十条时
  // 占掉列表渲染的一大块). 待审核时照旧渲染、只置灰: 作者编辑之后资源可能转为待审核,
  // 触发按钮要留着, 弹窗关闭后焦点才有处可还
  const canModerateAny = can(user, 'content.moderateAny')
  const canManageResource = (resource: GameResource) =>
    canModerateAny || user.uid === resource.userId

  // 按压缩放动画参考首页 GalgameCard (isPressable), 缩放幅度更轻 (0.99);
  // 只在会触发整卡导航的按压上出现, 点卡内交互元素不缩放
  const renderResourceCard = (resource: GameResource) => (
    <div
      key={resource.id}
      id={`resource-${resource.id}`}
      className={cn(
        'group/resource-card cursor-pointer border p-3 rounded-2xl border-default-200 transition tap-highlight-transparent hover:border-primary-400 data-[pressed]:scale-[0.99]',
        highlightedResourceId === resource.id &&
          'ring-2 ring-primary ring-offset-2 ring-offset-background'
      )}
      onClick={(event) => handleResourceCardClick(event, resource)}
      onPointerDown={(event) => {
        if (!isNavigationBlocked(event)) {
          event.currentTarget.setAttribute('data-pressed', '')
        }
      }}
      onPointerUp={clearPressed}
      onPointerLeave={clearPressed}
      onPointerCancel={clearPressed}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            {resource.name && (
              <h3
                className={cn('font-medium', kunCjkIndentClass(resource.name))}
              >
                <Link
                  href={buildResourceDetailPath(resource.uniqueId, resource.id)}
                  prefetch={false}
                  className="transition-colors group-hover/resource-card:text-primary"
                >
                  {resource.name}
                </Link>
              </h3>
            )}
            <ResourceInfo resource={resource} />
            {isPendingStatus('resource', resource.status) && (
              <Tooltip content="审核中，仅你和管理员可见">
                <Chip color="warning" variant="flat" size="sm">
                  待审核
                </Chip>
              </Tooltip>
            )}
          </div>
          {canManageResource(resource) && (
            <Dropdown
              onOpenChange={(isOpen) => {
                // 编辑表单在 Resource.tsx 里是懒加载的, 打开操作菜单时先预热
                if (isOpen) {
                  void LazyEditResourceDialog.preload()
                }
              }}
            >
              <DropdownTrigger>
                <KunButton
                  variant="light"
                  isIconOnly
                  aria-label="资源操作"
                  size="sm"
                >
                  <MoreHorizontal className="size-4" />
                </KunButton>
              </DropdownTrigger>
              <DropdownMenu
                aria-label="Resource actions"
                disabledKeys={
                  isPendingStatus('resource', resource.status)
                    ? ['edit', 'delete']
                    : []
                }
              >
                <DropdownItem
                  key="edit"
                  startContent={<Edit className="size-4" />}
                  onPress={() => {
                    setEditResource(resource)
                    onOpenEdit()
                  }}
                >
                  编辑
                </DropdownItem>
                <DropdownItem
                  key="delete"
                  className="text-danger"
                  color="danger"
                  startContent={<Trash2 className="size-4" />}
                  onPress={() => {
                    setDeleteResourceId(resource.id)
                    onOpenDelete()
                  }}
                >
                  删除
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          )}
        </div>
        <ResourceDownload
          resource={resource}
          updateResourceLocal={updateResourceLocal}
        />
      </div>
    </div>
  )

  return (
    <Tabs
      aria-label="资源分区"
      selectedKey={selectedSection}
      onSelectionChange={(key) => setSelectedSection(key as ResourceSection)}
      className="mb-4"
    >
      {SUPPORTED_RESOURCE_SECTION.map((section) => {
        const sectionResources = categorizedResources[section]
        const official = sectionResources.filter((r) => isOfficialResource(r))
        const community = sectionResources.filter((r) => !isOfficialResource(r))

        return (
          <Tab
            key={section}
            title={RESOURCE_SECTION_MAP[section]}
            className="w-full"
          >
            <div className="space-y-6">
              {official.length > 0 && (
                <Card>
                  <CardHeader>
                    <Link href="/" prefetch={false}>
                      <User
                        avatarProps={{
                          src: '/logo.webp',
                          radius: 'none',
                          classNames: {
                            base: 'bg-transparent'
                          }
                        }}
                        description={`${kunMoyuMoe.titleShort} 官方提供的 Galgame 下载资源`}
                        name={`${kunMoyuMoe.titleShort} 官方 (推荐下载)`}
                      />
                    </Link>
                  </CardHeader>
                  <CardBody className="space-y-2 gap-3">
                    {official.map((res) => renderResourceCard(res))}
                  </CardBody>
                </Card>
              )}

              {community.length > 0 && (
                <Card>
                  <CardHeader>
                    <Link target="_blank" href={kunMoyuMoe.domain.forum}>
                      <User
                        avatarProps={{
                          src: '/sooner/琥珀.webp',
                          classNames: {
                            base: 'bg-transparent'
                          }
                        }}
                        description={`来自 ${kunMoyuMoe.titleShort} 用户自行发布的下载资源`}
                        name={`${kunMoyuMoe.titleShort} 社区下载资源`}
                      />
                    </Link>
                  </CardHeader>
                  <CardBody className="space-y-3">
                    {community.map((res) => renderResourceCard(res))}
                  </CardBody>
                </Card>
              )}

              {section === 'patch' && (
                <Card>
                  <CardHeader>
                    <Link target="_blank" href="https://www.moyu.moe/">
                      <User
                        avatarProps={{
                          src: '/moyu-moe.webp',
                          classNames: {
                            base: 'bg-transparent'
                          }
                        }}
                        description="来自鲲 Galgame 补丁的补丁下载资源"
                        name="鲲 Galgame 补丁"
                      />
                    </Link>
                  </CardHeader>
                  <CardBody className="space-y-3">
                    {kunLoading ? (
                      <KunLoading hint="正在加载鲲 Galgame 补丁..." />
                    ) : kunResources.length > 0 ? (
                      <>
                        {kunResources.map((resource) => (
                          <div
                            key={resource.id}
                            className="border p-3 rounded-2xl border-default-200"
                          >
                            <div className="space-y-2">
                              <KunResourceInfo resource={resource} />
                              <KunResourceDownload resource={resource} />
                            </div>
                          </div>
                        ))}
                      </>
                    ) : kunError ? (
                      <KunNull message={kunError} />
                    ) : (
                      (!vndbId || kunLoaded) && (
                        <KunNull message="本游戏在鲲 Galgame 补丁暂无对应补丁" />
                      )
                    )}
                  </CardBody>
                </Card>
              )}

              {section !== 'patch' &&
                official.length === 0 &&
                community.length === 0 && (
                  <KunNull
                    message={`本游戏暂无 ${RESOURCE_SECTION_MAP[section]}`}
                  />
                )}
            </div>
          </Tab>
        )
      })}
    </Tabs>
  )
}
