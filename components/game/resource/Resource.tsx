'use client'

import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { Alert } from '~/components/ui/Alert'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Plus } from 'lucide-react'
import { kunFetchDelete, kunFetchGet } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { ResourceTabs } from './Tabs'
import { KunLoading } from '~/components/kun/Loading'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '~/components/game/header/LazyDialogFallback'
import { LazyEditResourceDialog } from './edit/LazyEditResourceDialog'
import { useUserStore } from '~/store/userStore'
import { patchKunUser } from '~/store/session'
import { POINT_RULES } from '~/constants/points'
import { enterResourceView, getResourceView } from './resourceView'
import toast from 'react-hot-toast'
import type { GameResource } from '~/types/api/game'
import { KunButton } from '~/components/ui/Button'

// 发布 / 编辑表单连带 zod / RHF / Select / 上传与人机验证, 只有发布者和作者 / 管理员
// 用得到; 静态导入会让每位打开资源 tab 的访客在资源列表出现前多下约 107KB gz.
// Modal 关闭时不渲染 children, 故首次打开才开始加载. 编辑表单的持有者在 ./edit/LazyEditResourceDialog
const PublishResource = kunLazy(
  () => import('./publish/PublishResource').then((m) => m.PublishResource),
  {
    fallback: <LazyDialogFallback hint="正在加载发布表单..." />,
    failed: kunLazyDialogFailed
  }
)

interface Props {
  id: number
  vndbId: string
  onLoaded?: () => void
  targetResourceId: number | null
  targetResourceSection: string | null
}

export const Resources = ({
  id,
  vndbId,
  onLoaded,
  targetResourceId,
  targetResourceSection
}: Props) => {
  // 初值为 true: 否则挂载首帧会把空列表画成「本游戏暂无」并预加载 null.webp
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [resources, setResources] = useState<GameResource[]>([])
  const uid = useUserStore((state) => state.user.uid)
  const [isViewRestored] = useState(() => enterResourceView(id))
  // 后退还原时按离开前的列表高度占位, 列表 (含补丁分区里异步加载的鲲补丁) 长回
  // 这个高度才撤掉; 否则浏览器恢复的滚动位置会被截断. 列表确实变短时兜底撤掉
  const [reservedHeight, setReservedHeight] = useState(() =>
    isViewRestored ? getResourceView().listHeight : null
  )
  const listRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = listRef.current
    if (!element) {
      return
    }
    const observer = new ResizeObserver(() => {
      const height = element.offsetHeight
      getResourceView().listHeight = height
      setReservedHeight((current) =>
        current !== null && height >= current ? null : current
      )
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (loading || reservedHeight === null) {
      return
    }
    const timer = window.setTimeout(() => setReservedHeight(null), 3000)
    return () => window.clearTimeout(timer)
  }, [loading, reservedHeight])

  // 用 layout effect: 先于 ResourceTabs 定位卡片的 passive effect 执行, 深链带
  // resourceId 且卡片存在时, 父组件滚到 tabs 的平滑滚动会被随后滚到卡片的那次覆盖
  useLayoutEffect(() => {
    if (!loading) {
      onLoaded?.()
    }
  }, [loading])

  const fetchData = async () => {
    setLoading(true)
    setError(null)
    const res = await kunFetchGet('/game/resource', {
      gameId: Number(id)
    })
    if (typeof res === 'string') {
      toast.error(res)
      setError(res)
      setLoading(false)
      return
    }
    // 全部卡片一次画出, 几十条时是一段很长的主线程任务: 放进 transition 让 React 分段
    // 渲染, 中途能响应输入. 两个 setState 要在同一个 transition 里: 拆开的话
    // ResourceTabs 会先拿着空列表挂载, 深链的目标分区就锁在链接带的旧分区上
    startTransition(() => {
      setResources(res)
      setLoading(false)
    })
  }

  useEffect(() => {
    fetchData()
  }, [])

  // 资源的服务端字段 (点赞状态 / 计数等) 只由这份列表持有, 卡片里的交互组件受控,
  // 结果经这里回写; 切分区卸载卡片后再挂载才不会按列表里的旧值重新初始化
  const updateResourceLocal = (
    resourceId: number,
    partial: Partial<GameResource>
  ) => {
    setResources((prev) =>
      prev.map((resource) =>
        resource.id === resourceId ? { ...resource, ...partial } : resource
      )
    )
  }

  const {
    isOpen: isOpenCreate,
    onOpen: onOpenCreate,
    onClose: onCloseCreate
  } = useDisclosure()

  const {
    isOpen: isOpenEdit,
    onOpen: onOpenEdit,
    onClose: onCloseEdit
  } = useDisclosure()
  const [editResource, setEditResource] = useState<GameResource | null>(null)

  const {
    isOpen: isOpenDelete,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const [deleteResourceId, setDeleteResourceId] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const handleDeleteResource = async () => {
    const isOwn =
      resources.find(({ id }) => id === deleteResourceId)?.userId === uid
    setDeleting(true)
    try {
      const res = await kunFetchDelete('/game/resource', {
        resourceId: deleteResourceId
      })
      kunErrorHandler(res, () => {
        setResources((prev) =>
          prev.filter((resource) => resource.id !== deleteResourceId)
        )
        // 发布奖励随删除从作者那里收回; 管理员删别人的不动自己的余额
        if (isOwn) {
          patchKunUser({
            moemoepointDelta: -POINT_RULES.resourcePublish.credit
          })
        }
        setDeleteResourceId(0)
        onCloseDelete()
        toast.success('删除资源链接成功')
      })
    } catch {
      toast.error('删除资源链接失败, 请稍后重试')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mt-4 space-y-4">
      {uid > 0 && (
        <div className="flex justify-end">
          <KunButton
            color="primary"
            variant="flat"
            startContent={<Plus className="size-4" />}
            onPress={onOpenCreate}
            {...kunPreloadIntentProps(PublishResource)}
          >
            添加资源
          </KunButton>
        </div>
      )}

      <div
        style={
          reservedHeight !== null ? { minHeight: reservedHeight } : undefined
        }
      >
        <div ref={listRef}>
          <KunListRegion>
            {loading ? (
              <KunLoading hint="正在获取 Galgame 资源数据..." />
            ) : error !== null ? (
              <KunListError message={error} onRetry={() => void fetchData()} />
            ) : (
              <ResourceTabs
                vndbId={vndbId}
                resources={resources}
                targetResourceId={targetResourceId}
                targetResourceSection={targetResourceSection}
                isViewRestored={isViewRestored}
                setEditResource={setEditResource}
                onOpenEdit={onOpenEdit}
                onOpenDelete={onOpenDelete}
                setDeleteResourceId={setDeleteResourceId}
                updateResourceLocal={updateResourceLocal}
              />
            )}
          </KunListRegion>
        </div>
      </div>

      <Modal
        size="3xl"
        isOpen={isOpenCreate}
        onClose={onCloseCreate}
        scrollBehavior="outside"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        <PublishResource
          gameId={id}
          onClose={onCloseCreate}
          onSuccess={(res) => {
            // 列表没读到时只接上这一条, 看上去就像全部: 重取整份
            if (error !== null) {
              void fetchData()
            } else {
              setResources([res, ...resources])
            }
            onCloseCreate()
          }}
        />
      </Modal>

      <Modal
        size="3xl"
        isOpen={isOpenEdit}
        onClose={onCloseEdit}
        scrollBehavior="outside"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        <LazyEditResourceDialog
          onClose={onCloseEdit}
          resource={editResource!}
          onSuccess={(res) => {
            // 编辑的响应与这份列表出自同一份投影与映射 (点赞两项也是真值), 整条换进去
            setResources((prevResources) =>
              prevResources.map((resource) =>
                resource.id === res.id ? res : resource
              )
            )
            onCloseEdit()
          }}
        />
      </Modal>

      <Modal isOpen={isOpenDelete} onClose={onCloseDelete} placement="center">
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">
            删除资源链接
          </ModalHeader>
          <ModalBody>
            <p>
              您确定要删除这条资源链接吗,
              这将会导致您发布资源链接获得的萌萌点被扣除, 该操作不可撤销
            </p>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseDelete}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleDeleteResource}
              isPending={deleting}
            >
              删除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}
