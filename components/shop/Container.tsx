'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Lollipop, ShoppingBag } from 'lucide-react'
import { KunHeader } from '~/components/kun/Header'
import { kunAnnounce } from '~/components/kun/toast/announcement'
import { Skeleton } from '~/components/ui/Skeleton'
import { Tab, Tabs } from '~/components/ui/Tabs'
import { applyPointBalanceSnapshot } from '~/store/session'
import { useUserStore } from '~/store/userStore'
import { kunFetchPost } from '~/utils/kunFetch'
import { getShopOfferAction } from '~/utils/shop/offerAction'
import { MyOrders } from './MyOrders'
import { OfferCard } from './OfferCard'
import { PurchaseModal } from './PurchaseModal'
import {
  SHOP_DIALOG_CLOSED,
  createShopPurchaseRunner,
  reduceShopDialog
} from './purchaseFlow'
import {
  formatShopPoints,
  getShopFailureHint,
  replaceShopOffer
} from './shopView'
import type { ReactElement } from 'react'
import type { KunTabProps } from '~/components/ui/Tabs'
import type { KunSessionStatus } from '~/store/userStore'
import type { ShopPageData } from '~/types/api/shop'
import type { ShopDialogEvent, ShopPurchaseOutcome } from './purchaseFlow'

type ShopTab = 'shop' | 'orders'

// 弹窗之外说一次失败 (播报与 toast): 原因之后接上去哪里核对的那一句
const describeShopFailure = (message: string) => {
  const hint = getShopFailureHint(message)
  return hint ? `${message}。${hint}` : message
}

// 离开商店页之后才落地的结果: 弹窗已经不在了, 用 toast 说一声。成交的码在「我的物品」里,
// 提示里不带码
const noticeDetachedOutcome = (outcome: ShopPurchaseOutcome) => {
  if (outcome.kind === 'success') {
    toast.success('萌萌点商店的购买已完成, 兑换码可在「我的物品」中查看')
  } else {
    toast.error(`萌萌点商店: ${describeShopFailure(outcome.message)}`)
  }
}

// 余额一栏在会话判定前后占同样的位置: pending 时是同尺寸的骨架, 游客没有这一栏
const ShopBalance = ({
  status,
  balance
}: {
  status: KunSessionStatus
  balance: number
}) => {
  if (status === 'guest') {
    return null
  }
  if (status === 'pending') {
    return (
      <Skeleton className="ml-4 h-9 w-28 shrink-0 self-start rounded-full" />
    )
  }
  return (
    <p className="ml-4 flex h-9 shrink-0 items-center gap-1.5 self-start rounded-full bg-default-100 px-3 text-sm">
      <Lollipop className="size-4 text-primary" />
      <span className="text-default-500">余额</span>
      <span className="font-semibold tabular-nums text-foreground">
        {formatShopPoints(balance)}
      </span>
    </p>
  )
}

interface Props {
  data: ShopPageData
}

export const ShopContainer = ({ data }: Props) => {
  const status = useUserStore((state) => state.status)
  const uid = useUserStore((state) => state.user.uid)
  const balance = useUserStore((state) => state.user.moemoepoint)
  // 只从服务端的 props 播种一次; 之后只由购买应答里的 offer 整条替换 (库存与本人用量以服务端为准)
  const [offers, setOffers] = useState(data.offers)
  const [tab, setTab] = useState<ShopTab>('shop')
  const [dialog, setDialog] = useState(SHOP_DIALOG_CLOSED)
  // 在途的那个商品, 只给渲染用; 真正挡住第二次购买的是 runner 里同步置位的标记
  const [purchasingOfferId, setPurchasingOfferId] = useState<number | null>(
    null
  )
  // 每成交一单加一: 「我的物品」以它为 key, 下一次看到时重新取
  const [ordersVersion, setOrdersVersion] = useState(0)
  // 单飞在这里, 不在弹窗里: 弹窗关上时 ModalContent 卸载, 请求却可能还在路上。幂等键活得更久,
  // 在 sessionStorage 里 (purchaseFlow.ts)
  const [runner] = useState(() =>
    createShopPurchaseRunner((body) => kunFetchPost('/shop/order', body))
  )
  const mountedRef = useRef(false)

  // 镜像里的余额可能落后 (被点赞之类由别人触发的变动不写回): 以服务端随这一页读出的为准。
  // 整页加载时要等会话判定之后才落得下去, 所以跟着 status 再试。用 layout effect: 不先画一帧旧余额
  const { balance: pageBalance } = data
  useLayoutEffect(() => {
    if (status === 'authenticated' && pageBalance) {
      applyPointBalanceSnapshot(pageBalance)
    }
  }, [status, pageBalance])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const isAuthenticated = status === 'authenticated'
  const activeTab: ShopTab = isAuthenticated ? tab : 'shop'
  const viewer = { status, balance }
  const dialogOffer =
    offers.find((offer) => offer.id === dialog.offerId) ?? null

  const dispatchDialog = (event: ShopDialogEvent) =>
    setDialog((state) => reduceShopDialog(state, event))

  const openPurchase = (offerId: number) => {
    // 卡片按钮在有购买在途时已经禁用, 这里再挡一次
    if (runner.inFlight !== null) {
      return
    }
    dispatchDialog({ type: 'open', offerId })
  }

  const confirmPurchase = async () => {
    // 价格取这一次渲染里弹窗显示的那一条: 服务端拿它与库里的比, 不符就不成交
    if (!dialogOffer) {
      return
    }
    const pending = runner.start(uid, dialogOffer)
    if (!pending) {
      return
    }
    setPurchasingOfferId(dialogOffer.id)
    dispatchDialog({ type: 'submit' })

    const outcome = await pending
    if (outcome.kind === 'success' && outcome.result.balance) {
      // 用服务端成交之后读到的余额, 不自己减价格: 这把键可能是离开商店页之前用过的, 回来时页面
      // 下传的余额已经扣过那一单, 再减就少算一次
      applyPointBalanceSnapshot(outcome.result.balance)
    }
    if (!mountedRef.current) {
      noticeDetachedOutcome(outcome)
      return
    }

    setPurchasingOfferId(null)
    if (outcome.kind === 'success') {
      setOffers((current) => replaceShopOffer(current, outcome.result.offer))
      setOrdersVersion((version) => version + 1)
    } else {
      kunAnnounce(describeShopFailure(outcome.message), 'assertive')
    }
    dispatchDialog({ type: 'settle', outcome })
  }

  // 标签页按子元素的类型认子项, 整段留在这个客户端模块里 (见 .claude/rules/ui-usage.md)。
  // 「我的物品」只给已登录的访客: 会话判定之前与游客只有「商店」
  const tabs: ReactElement<KunTabProps>[] = [
    <Tab key="shop" title="商店">
      {offers.length ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {offers.map((offer) => (
            <li key={offer.id}>
              <OfferCard
                offer={offer}
                viewer={viewer}
                purchasingOfferId={purchasingOfferId}
                onPurchase={openPurchase}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-default-500">
          <ShoppingBag className="size-8 text-default-400" />
          <p>商店还没有上架商品</p>
        </div>
      )}
    </Tab>
  ]
  if (isAuthenticated) {
    tabs.push(
      <Tab key="orders" title="我的物品">
        <MyOrders key={ordersVersion} onBrowseShop={() => setTab('shop')} />
      </Tab>
    )
  }

  return (
    <div className="container mx-auto my-4 space-y-6">
      <KunHeader
        name="萌萌点商店"
        description="用萌萌点兑换各种兑换码"
        headerEndContent={<ShopBalance status={status} balance={balance} />}
      />

      <div>
        <Tabs
          aria-label="萌萌点商店"
          selectedKey={activeTab}
          onSelectionChange={(key) =>
            setTab(key === 'orders' ? 'orders' : 'shop')
          }
        >
          {tabs}
        </Tabs>
      </div>

      <PurchaseModal
        dialog={dialog}
        offer={dialogOffer}
        balance={balance}
        canConfirm={
          dialogOffer !== null &&
          getShopOfferAction(dialogOffer, viewer).kind === 'purchase'
        }
        isPending={
          purchasingOfferId !== null && purchasingOfferId === dialog.offerId
        }
        onConfirm={confirmPurchase}
        onClose={() => dispatchDialog({ type: 'close' })}
      />
    </div>
  )
}
