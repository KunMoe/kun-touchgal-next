import { useId } from 'react'
import { LogIn, Lollipop } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { cn } from '~/utils/cn'
import { kunCjkIndentClass } from '~/utils/kunCjkIndent'
import { buildKunLoginHref } from '~/utils/loginRedirect'
import { getShopOfferAction } from '~/utils/shop/offerAction'
import { getShopOfferFacts } from '~/utils/shop/offerFacts'
import type { ShopOfferViewer } from '~/utils/shop/offerAction'
import type { ShopOfferView } from '~/types/api/shop'

const SHOP_LOGIN_HREF = buildKunLoginHref('/shop', '')

const CARD_CLASS_NAME =
  'flex h-full flex-col gap-3 rounded-[22px] border border-default-200/60 bg-background p-4 shadow-[0_12px_32px_rgba(15,23,42,0.05)] sm:p-5 dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]'

// 卡片上的按钮宽度不随文案 (购买 / 还差 N 点 / 登录后购买) 跳动太多
const ACTION_CLASS_NAME = 'min-w-24 shrink-0'

interface Props {
  offer: ShopOfferView
  viewer: ShopOfferViewer
  // 页面上在途的那次购买的商品; 没有在途的为 null。单飞: 有一次在途时别的卡片不能再开始
  purchasingOfferId: number | null
  onPurchase: (offerId: number) => void
}

export const OfferCard = ({
  offer,
  viewer,
  purchasingOfferId,
  onPurchase
}: Props) => {
  const titleId = useId()
  const action = getShopOfferAction(offer, viewer)
  const isSoldOut = action.kind === 'soldOut'

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        CARD_CLASS_NAME,
        // 售罄的留在原位, 只是退到背景里
        isSoldOut && 'bg-default-50 shadow-none dark:bg-content1/60'
      )}
    >
      <div className="space-y-1.5">
        <h2
          id={titleId}
          className={cn(
            'line-clamp-2 text-base font-semibold leading-snug wrap-break-word sm:text-lg',
            isSoldOut && 'text-default-500',
            kunCjkIndentClass(offer.title)
          )}
        >
          {offer.title}
        </h2>
        {/* 说明是运营写的纯文本: 按文本渲染, 保留换行, 卡片上最多四行 (全文在购买弹窗里) */}
        {offer.description && (
          <p className="line-clamp-4 whitespace-pre-line text-sm leading-6 text-default-500 wrap-break-word">
            {offer.description}
          </p>
        )}
      </div>

      <p className="text-xs text-default-500">
        {getShopOfferFacts(offer).join(' · ')}
      </p>

      <div className="mt-auto flex items-center justify-between gap-3 pt-1">
        <p className="flex min-w-0 items-center gap-1.5">
          <Lollipop
            className={cn(
              'size-4 shrink-0',
              isSoldOut ? 'text-default-400' : 'text-primary'
            )}
          />
          <span
            className={cn(
              'text-lg font-semibold tabular-nums',
              isSoldOut && 'text-default-500'
            )}
          >
            {offer.price}
          </span>
          <span className="text-sm text-default-500">萌萌点</span>
        </p>

        {action.kind === 'signIn' ? (
          <KunLinkButton
            href={SHOP_LOGIN_HREF}
            color="primary"
            variant="flat"
            startContent={<LogIn className="size-4" />}
            className={ACTION_CLASS_NAME}
          >
            {action.label}
          </KunLinkButton>
        ) : action.kind === 'purchase' ? (
          <KunButton
            color="primary"
            className={ACTION_CLASS_NAME}
            isPending={purchasingOfferId === offer.id}
            isDisabled={
              purchasingOfferId !== null && purchasingOfferId !== offer.id
            }
            onPress={() => onPurchase(offer.id)}
          >
            {action.label}
          </KunButton>
        ) : (
          <KunButton className={ACTION_CLASS_NAME} isDisabled>
            {action.label}
          </KunButton>
        )}
      </div>
    </article>
  )
}
