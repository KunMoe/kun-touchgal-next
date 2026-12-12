'use client'

import { useState } from 'react'
import { Plus, ShoppingBag } from 'lucide-react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody } from '~/components/ui/Card'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { kunFetchGet, kunFetchPut } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { withFreshShopCodes } from './changes'
import { CodeClearModal } from './CodeClearModal'
import { CodeImportModal } from './CodeImportModal'
import { OfferCard } from './OfferCard'
import { OfferFormModal } from './OfferFormModal'
import type { ShopCodeClearScope } from '~/constants/shop'
import type { AdminShopOffer } from '~/types/api/shop'
import type { ShopCodeClearTarget } from './CodeClearModal'

interface Props {
  initialOffers: AdminShopOffer[]
}

export const ShopAdminContainer = ({ initialOffers }: Props) => {
  const [offers, setOffers] = useState(initialOffers)
  // 正在上架 / 下架的商品
  const [toggling, setToggling] = useState<ReadonlySet<number>>(new Set())

  // 弹窗的对象在打开时定下, 关闭时不清: 退场动画期间弹窗还要显示它。编辑以这一份为差量的基线
  const formModal = useDisclosure()
  const [formOffer, setFormOffer] = useState<AdminShopOffer | null>(null)
  const importModal = useDisclosure()
  const [importOffer, setImportOffer] = useState<AdminShopOffer | null>(null)
  const clearModal = useDisclosure()
  const [clearTarget, setClearTarget] = useState<ShopCodeClearTarget | null>(
    null
  )

  const replaceOffer = (next: AdminShopOffer) =>
    setOffers((prev) =>
      prev.map((offer) => (offer.id === next.id ? next : offer))
    )

  const openCreate = () => {
    setFormOffer(null)
    formModal.onOpen()
  }

  const openEdit = (offer: AdminShopOffer) => {
    setFormOffer(offer)
    formModal.onOpen()
  }

  const openImport = (offer: AdminShopOffer) => {
    setImportOffer(offer)
    importModal.onOpen()
  }

  const openClear = (offer: AdminShopOffer, scope: ShopCodeClearScope) => {
    setClearTarget({ offer, scope })
    clearModal.onOpen()
  }

  const setOfferToggling = (id: number, isToggling: boolean) =>
    setToggling((prev) => {
      const next = new Set(prev)
      if (isToggling) {
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })

  // 上架 / 下架是只带 onSale 的一次合并更新, 应答是这一行的最新状态
  const toggleOnSale = async (offer: AdminShopOffer) => {
    setOfferToggling(offer.id, true)
    try {
      const res = await kunFetchPut('/admin/shop/offer', {
        id: offer.id,
        onSale: !offer.onSale
      })
      kunErrorHandler(res, (updated) => {
        replaceOffer(updated)
        toast.success(
          `已${updated.onSale ? '上架' : '下架'}「${updated.title}」`
        )
      })
    } finally {
      setOfferToggling(offer.id, false)
    }
  }

  // 导入 / 清理之后重新取一次列表, 只换这个商品的码计数 (不在本地推算)
  const refreshCodes = async (offerId: number) => {
    const res = await kunFetchGet('/admin/shop/offer')
    kunErrorHandler(res, (fresh) =>
      setOffers((prev) => withFreshShopCodes(prev, fresh, offerId))
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">萌萌点商店管理</h1>
          <p className="text-sm text-default-500">
            用户在商店页用萌萌点兑换商品,
            每卖出一件发出一个兑换码。卖出的兑换码不会被删除。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <KunLinkButton href="/shop" variant="flat">
            查看商店页
          </KunLinkButton>
          <KunButton
            color="primary"
            startContent={<Plus className="size-4" aria-hidden />}
            onPress={openCreate}
          >
            新建商品
          </KunButton>
        </div>
      </div>

      {offers.length ? (
        <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
          {offers.map((offer) => (
            <OfferCard
              key={offer.id}
              offer={offer}
              isToggling={toggling.has(offer.id)}
              onToggle={(target) => void toggleOnSale(target)}
              onEdit={openEdit}
              onImport={openImport}
              onClear={openClear}
            />
          ))}
        </div>
      ) : (
        <Card>
          <CardBody className="items-center gap-3 py-12 text-center">
            <ShoppingBag className="size-10 text-default-300" aria-hidden />
            <p className="font-medium">还没有商品</p>
            <p className="text-sm text-default-500">
              新建一个商品, 导入兑换码之后再上架。
            </p>
            <KunButton
              color="primary"
              variant="flat"
              startContent={<Plus className="size-4" aria-hidden />}
              onPress={openCreate}
            >
              新建商品
            </KunButton>
          </CardBody>
        </Card>
      )}

      <OfferFormModal
        isOpen={formModal.isOpen}
        offer={formOffer}
        onClose={formModal.onClose}
        onCreated={(created) => setOffers((prev) => [created, ...prev])}
        onUpdated={replaceOffer}
      />

      <CodeImportModal
        isOpen={importModal.isOpen}
        offer={importOffer}
        onClose={importModal.onClose}
        onImported={(offerId) => void refreshCodes(offerId)}
      />

      <CodeClearModal
        isOpen={clearModal.isOpen}
        target={clearTarget}
        onClose={clearModal.onClose}
        onCleared={(offerId) => void refreshCodes(offerId)}
      />
    </div>
  )
}
