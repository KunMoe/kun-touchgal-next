'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { kunFetchDelete } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { describeShopCodeClear, shopCodesToClear } from './changes'
import type { ShopCodeClearScope } from '~/constants/shop'
import type { AdminShopOffer } from '~/types/api/shop'

export interface ShopCodeClearTarget {
  offer: AdminShopOffer
  scope: ShopCodeClearScope
}

interface Props {
  isOpen: boolean
  target: ShopCodeClearTarget | null
  onClose: () => void
  // 清理之后由列表刷新这个商品的码计数
  onCleared: (offerId: number) => void
}

// 清理未卖出的兑换码之前的确认: 写明删哪一种、按当前计数删多少, 以及卖出的码不会被删
export const CodeClearModal = ({
  isOpen,
  target,
  onClose,
  onCleared
}: Props) => {
  const [clearing, setClearing] = useState(false)

  const handleClear = async () => {
    if (!target) {
      return
    }
    const { offer, scope } = target
    setClearing(true)
    try {
      const res = await kunFetchDelete('/admin/shop/code', {
        offerId: offer.id,
        scope
      })
      kunErrorHandler(res, (result) => {
        const outcome = describeShopCodeClear(result)
        if (outcome.ok) {
          toast.success(outcome.message)
        } else {
          toast(outcome.message)
        }
        onCleared(offer.id)
        onClose()
      })
    } finally {
      setClearing(false)
    }
  }

  const count = target ? shopCodesToClear(target.offer.codes, target.scope) : 0
  const isAll = target?.scope === 'all'

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!clearing) {
          onClose()
        }
      }}
      isDismissable={!clearing}
      isKeyboardDismissDisabled={clearing}
      placement="center"
    >
      <ModalContent>
        <ModalHeader>
          {isAll ? '清空全部未卖出的兑换码' : '清理已过期的兑换码'}
        </ModalHeader>
        {target && (
          <ModalBody className="gap-3 text-sm leading-6">
            <p>
              将删除「
              <span className="break-words font-medium">
                {target.offer.title}
              </span>
              」
              {isAll ? (
                <>
                  全部 <strong className="tabular-nums">{count}</strong>{' '}
                  个未卖出的兑换码 (可卖 {target.offer.codes.available}{' '}
                  个、已过期 {target.offer.codes.expired} 个)。
                </>
              ) : (
                <>
                  <strong className="tabular-nums">{count}</strong>{' '}
                  个已过期、未卖出的兑换码。
                </>
              )}
            </p>
            {isAll && target.offer.onSale && (
              <p className="rounded-lg bg-warning-50 px-3 py-2 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400">
                这个商品仍在上架, 清空后前台会显示已售罄。
              </p>
            )}
            <p className="text-default-500">
              已卖出的 {target.offer.codes.claimed} 个兑换码不会被删除,
              买家的订单与兑换码不受影响。数量以删除时为准, 删除后不可恢复。
            </p>
          </ModalBody>
        )}
        <ModalFooter>
          <KunButton variant="light" isDisabled={clearing} onPress={onClose}>
            取消
          </KunButton>
          <KunButton color="danger" isPending={clearing} onPress={handleClear}>
            {isAll ? '确认清空' : '确认清理'}
          </KunButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
