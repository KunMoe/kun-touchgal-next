import { useEffect, useRef } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { kunAnnounce } from '~/components/kun/toast/announcement'
import { cn } from '~/utils/cn'
import { kunCjkIndentClass } from '~/utils/kunCjkIndent'
import { ShopCopyCodeButton } from './CopyCodeButton'
import {
  formatShopCodeExpiry,
  formatShopPoints,
  getShopBalanceAfter,
  getShopFailureHint,
  shopFailureNeedsRefresh
} from './shopView'
import type { ReactNode } from 'react'
import type { ShopDialogState } from './purchaseFlow'
import type { ShopOfferView, ShopPurchaseResult } from '~/types/api/shop'

interface Props {
  dialog: ShopDialogState
  // dialog.offerId 对应的那一条 (列表里的最新状态); 成功页不读它, 只读应答
  offer: ShopOfferView | null
  balance: number
  // 卡片上的按钮此刻是不是「购买」(会话、余额、库存、限购都过得去)
  canConfirm: boolean
  // 这个商品的购买请求在途
  isPending: boolean
  onConfirm: () => void
  onClose: () => void
}

// 在途状态与应答不在这里: 弹窗关上时 ModalContent 卸载, 请求却还在路上, 都由 Container 持有
export const PurchaseModal = ({
  dialog,
  offer,
  balance,
  canConfirm,
  isPending,
  onConfirm,
  onClose
}: Props) => (
  <Modal
    isOpen={dialog.isOpen}
    onClose={onClose}
    placement="center"
    scrollBehavior="inside"
  >
    <ModalContent>
      {(close) =>
        dialog.view.step === 'success' ? (
          <PurchaseSuccess result={dialog.view.result} onClose={close} />
        ) : offer ? (
          <PurchaseConfirm
            offer={offer}
            balance={balance}
            error={dialog.view.error}
            canConfirm={canConfirm}
            isPending={isPending}
            onConfirm={onConfirm}
            onClose={close}
          />
        ) : null
      }
    </ModalContent>
  </Modal>
)

const Row = ({
  label,
  children,
  strong = false
}: {
  label: string
  children: ReactNode
  strong?: boolean
}) => (
  <div className="flex items-center justify-between gap-4">
    <dt className="text-default-600">{label}</dt>
    <dd
      className={cn(
        'tabular-nums',
        strong ? 'font-semibold text-foreground' : 'text-default-700'
      )}
    >
      {children}
    </dd>
  </div>
)

interface ConfirmProps {
  offer: ShopOfferView
  balance: number
  error: string | null
  canConfirm: boolean
  isPending: boolean
  onConfirm: () => void
  onClose: () => void
}

const PurchaseConfirm = ({
  offer,
  balance,
  error,
  canConfirm,
  isPending,
  onConfirm,
  onClose
}: ConfirmProps) => {
  const needsRefresh = error !== null && shopFailureNeedsRefresh(error)
  const failureHint = error !== null ? getShopFailureHint(error) : null

  return (
    <>
      <ModalHeader>确认购买</ModalHeader>
      <ModalBody className="gap-4">
        <div className="space-y-1.5">
          <p
            className={cn(
              'text-base font-semibold leading-snug wrap-break-word',
              kunCjkIndentClass(offer.title)
            )}
          >
            {offer.title}
          </p>
          {offer.description && (
            <p className="whitespace-pre-line text-sm leading-6 text-default-500 wrap-break-word">
              {offer.description}
            </p>
          )}
        </div>

        <dl className="space-y-2 rounded-xl bg-default-100 px-4 py-3 text-sm">
          <Row label="价格">{offer.price} 萌萌点</Row>
          <Row label="当前余额">{formatShopPoints(balance)}</Row>
          <Row label="购买后余额" strong>
            {formatShopPoints(getShopBalanceAfter(balance, offer.price))}
          </Row>
        </dl>

        <p className="text-sm text-warning-700 dark:text-warning-500">
          兑换码发出后不能退款
        </p>

        {error && (
          <p className="flex items-start gap-2 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span className="wrap-break-word">
              {error}
              {failureHint && <span className="mt-1 block">{failureHint}</span>}
            </span>
          </p>
        )}

        {isPending && (
          <p className="text-xs text-default-500">
            正在购买, 关闭弹窗不会取消这次购买, 有结果时会重新打开
          </p>
        )}
      </ModalBody>
      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          {isPending ? '关闭' : '取消'}
        </KunButton>
        {needsRefresh ? (
          // 价格变了、商品下架、余额不足或页面陈旧: 同一个请求再发只会再失败, 整页重新加载拿
          // 最新的商品与余额
          <KunButton color="primary" onPress={() => window.location.reload()}>
            刷新页面
          </KunButton>
        ) : (
          <KunButton
            color="primary"
            isPending={isPending}
            isDisabled={!canConfirm}
            onPress={onConfirm}
          >
            确认购买
          </KunButton>
        )}
      </ModalFooter>
    </>
  )
}

const SHOP_REPLAYED_NOTICE =
  '上一次购买当时已经成交, 这就是那一次的兑换码, 这次没有再扣点'

interface SuccessProps {
  result: ShopPurchaseResult
  onClose: () => void
}

// 不自动关闭: 码要让人看见、复制下来。重放 (这把键早先已经成交, 应答没送到) 多说一句: 键活过了
// 离开页面与刷新, 重放可能隔了很久, 不说的话想再买一个的人会以为这是新的一单
const PurchaseSuccess = ({ result, onClose }: SuccessProps) => {
  const { order, replayed } = result
  const copyRef = useRef<HTMLButtonElement>(null)

  // 持焦的「确认购买」随确认页一起卸载: 挂上之后把焦点交给「复制」并播报结果。在挂载后的
  // effect 里做, 焦点仍在弹窗之内 (同 components/auth/forgot/Forgot.tsx)
  useEffect(() => {
    copyRef.current?.focus()
    kunAnnounce(replayed ? SHOP_REPLAYED_NOTICE : '购买成功, 兑换码已发出')
  }, [replayed])

  return (
    <>
      <ModalHeader className="flex items-center gap-2">
        <CircleCheck className="size-5 shrink-0 text-success" />
        购买成功
      </ModalHeader>
      <ModalBody className="gap-4">
        <p
          className={cn(
            'text-base font-semibold leading-snug wrap-break-word',
            kunCjkIndentClass(order.offerTitle)
          )}
        >
          {order.offerTitle}
        </p>

        {replayed && (
          <p className="rounded-xl bg-default-100 px-4 py-3 text-sm text-default-700">
            {SHOP_REPLAYED_NOTICE}
          </p>
        )}

        <div className="space-y-2">
          <p className="text-sm text-default-500">兑换码</p>
          <div className="flex items-start gap-2">
            {/* 码是正文里可选中的文字: 等宽、整段可换行、不截断 */}
            <code className="min-w-0 flex-1 select-all whitespace-pre-wrap break-all rounded-xl bg-default-100 px-3 py-2 font-mono text-base text-foreground">
              {order.code}
            </code>
            <ShopCopyCodeButton
              ref={copyRef}
              code={order.code}
              label="复制兑换码"
            />
          </div>
          <p className="text-sm text-default-500">
            {formatShopCodeExpiry(order.codeExpiresAt)} · 花费 {order.price}{' '}
            萌萌点
          </p>
        </div>

        <p className="text-sm text-default-500">
          之后可以在「我的物品」中再次查看这个兑换码
        </p>
      </ModalBody>
      <ModalFooter>
        <KunButton color="primary" onPress={onClose}>
          关闭
        </KunButton>
      </ModalFooter>
    </>
  )
}
