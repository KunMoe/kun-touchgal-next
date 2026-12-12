'use client'

import {
  ChevronDown,
  Eraser,
  Pencil,
  TriangleAlert,
  Upload
} from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import { cn } from '~/utils/cn'
import { formatDate } from '~/utils/time'
import {
  formatShopOfferLimit,
  isShopOfferStranded,
  shopCodesToClear
} from './changes'
import type { ShopCodeClearScope } from '~/constants/shop'
import type { AdminShopOffer } from '~/types/api/shop'

interface Props {
  offer: AdminShopOffer
  // 这一行的上架 / 下架请求在途
  isToggling: boolean
  onToggle: (offer: AdminShopOffer) => void
  onEdit: (offer: AdminShopOffer) => void
  onImport: (offer: AdminShopOffer) => void
  onClear: (offer: AdminShopOffer, scope: ShopCodeClearScope) => void
}

export const OfferCard = ({
  offer,
  isToggling,
  onToggle,
  onEdit,
  onImport,
  onClear
}: Props) => {
  const stranded = isShopOfferStranded(offer)
  const expiredCount = shopCodesToClear(offer.codes, 'expired')
  const unsoldCount = shopCodesToClear(offer.codes, 'all')

  const stats = [
    { key: 'available', label: '可卖', value: offer.codes.available },
    { key: 'claimed', label: '已卖', value: offer.codes.claimed },
    { key: 'expired', label: '已过期', value: offer.codes.expired },
    { key: 'total', label: '合计', value: offer.codes.total }
  ]

  return (
    <Card
      className={cn(
        stranded && 'ring-2 ring-warning-400 dark:ring-warning-500/60'
      )}
    >
      <CardBody className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 text-lg font-semibold wrap-anywhere">
                {offer.title}
              </h2>
              <Chip
                size="sm"
                variant="flat"
                color={offer.onSale ? 'success' : 'default'}
              >
                {offer.onSale ? '在售' : '已下架'}
              </Chip>
            </div>
            <p className="text-xs text-default-500">
              #{offer.id} · 更新于{' '}
              {formatDate(offer.updated, { isShowYear: true, isPrecise: true })}
            </p>
          </div>
          <KunButton
            size="sm"
            color={offer.onSale ? 'default' : 'primary'}
            variant={offer.onSale ? 'flat' : 'solid'}
            isPending={isToggling}
            onPress={() => onToggle(offer)}
          >
            {offer.onSale ? '下架' : '上架'}
          </KunButton>
        </div>

        {offer.description ? (
          <p className="line-clamp-3 whitespace-pre-line break-words text-sm text-default-600">
            {offer.description}
          </p>
        ) : (
          <p className="text-sm text-default-400">没有商品说明</p>
        )}

        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="text-default-500">价格</dt>
            <dd className="font-medium tabular-nums">{offer.price} 萌萌点</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-default-500">限购</dt>
            <dd>{formatShopOfferLimit(offer)}</dd>
          </div>
        </dl>

        <dl
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          aria-label="兑换码数量"
        >
          {stats.map((stat) => (
            <div
              key={stat.key}
              className={cn(
                'rounded-lg bg-default-100 px-3 py-2',
                stat.key === 'available' &&
                  stranded &&
                  'bg-danger-50 text-danger-600 dark:bg-danger/10 dark:text-danger'
              )}
            >
              <dt
                className={cn(
                  'text-xs text-default-500',
                  stat.key === 'available' && stranded && 'text-current'
                )}
              >
                {stat.label}
              </dt>
              <dd className="text-lg font-semibold tabular-nums">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>

        {stranded && (
          <p className="flex items-start gap-2 rounded-lg bg-warning-50 px-3 py-2 text-sm leading-6 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400">
            <TriangleAlert className="mt-1 size-4 shrink-0" aria-hidden />
            <span>
              在售中但没有可卖的兑换码, 商店页显示为已售罄。导入兑换码,
              或者先下架这个商品。
            </span>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <KunButton
            size="sm"
            variant="flat"
            startContent={<Pencil className="size-4" aria-hidden />}
            onPress={() => onEdit(offer)}
          >
            编辑
          </KunButton>
          <KunButton
            size="sm"
            variant="flat"
            color="primary"
            startContent={<Upload className="size-4" aria-hidden />}
            onPress={() => onImport(offer)}
          >
            导入兑换码
          </KunButton>
          <Dropdown>
            <DropdownTrigger>
              <KunButton
                size="sm"
                variant="flat"
                color="danger"
                isDisabled={unsoldCount === 0}
                startContent={<Eraser className="size-4" aria-hidden />}
                endContent={<ChevronDown className="size-4" aria-hidden />}
              >
                清理兑换码
              </KunButton>
            </DropdownTrigger>
            <DropdownMenu aria-label={`清理「${offer.title}」的兑换码`}>
              <DropdownItem
                key="expired"
                isDisabled={expiredCount === 0}
                onPress={() => onClear(offer, 'expired')}
              >
                {`只清已过期的 (${expiredCount} 个)`}
              </DropdownItem>
              <DropdownItem
                key="all"
                color="danger"
                className="text-danger"
                onPress={() => onClear(offer, 'all')}
              >
                {`清空全部未卖出的 (${unsoldCount} 个)`}
              </DropdownItem>
            </DropdownMenu>
          </Dropdown>
        </div>
      </CardBody>
    </Card>
  )
}
