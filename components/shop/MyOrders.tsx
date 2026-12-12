import { Lollipop } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { KunLoading } from '~/components/kun/Loading'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { KunPagination } from '~/components/kun/Pagination'
import { useKunPagedList } from '~/hooks/useKunPagedList'
import { kunFetchGet } from '~/utils/kunFetch'
import { cn } from '~/utils/cn'
import { kunCjkIndentClass } from '~/utils/kunCjkIndent'
import { formatDate } from '~/utils/time'
import { ShopCopyCodeButton } from './CopyCodeButton'
import {
  SHOP_ORDER_PAGE_SIZE,
  formatShopCodeExpiry,
  toShopOrderItems
} from './shopView'
import type { ShopOrderItem } from './shopView'

// 「我的物品」: 买家本人的订单与兑换码, 新买的在前。码只经这个请求与购买应答到达浏览器,
// 不在页面的 HTML 与 RSC 载荷里。标签页切走时整块卸载, 每次切回来都从第 1 页重新取;
// 刚买成功时 Container 换 key 让它重新挂载, 所以新订单总在下一次看到时出现

interface ShopOrderQuery {
  page: number
  limit: number
}

const fetchShopOrderPage = async (query: ShopOrderQuery) => {
  const res = await kunFetchGet('/shop/order', {
    page: query.page,
    limit: query.limit
  })
  return typeof res === 'string'
    ? res
    : { items: toShopOrderItems(res.orders, Date.now()), total: res.total }
}

const ShopOrderRow = ({ order }: { order: ShopOrderItem }) => (
  <li className="space-y-2 py-4">
    <div className="flex items-start justify-between gap-3">
      <p
        className={cn(
          'min-w-0 font-medium leading-snug wrap-break-word',
          kunCjkIndentClass(order.offerTitle)
        )}
      >
        {order.offerTitle}
      </p>
      <p className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-default-500">
        <Lollipop className="size-3.5" />
        {order.price} 萌萌点
      </p>
    </div>

    <div className="flex items-start gap-2">
      <code
        className={cn(
          'min-w-0 flex-1 select-all whitespace-pre-wrap break-all rounded-xl bg-default-100 px-3 py-2 font-mono text-sm',
          order.isExpired ? 'text-default-500' : 'text-foreground'
        )}
      >
        {order.code}
      </code>
      <ShopCopyCodeButton
        code={order.code}
        label={`复制「${order.offerTitle}」的兑换码`}
      />
    </div>

    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-default-500">
      <span>
        购买于{' '}
        <time dateTime={order.created} className="tabular-nums">
          {formatDate(order.created, { isShowYear: true, isPrecise: true })}
        </time>
      </span>
      <span aria-hidden="true">·</span>
      <span className="tabular-nums">
        {formatShopCodeExpiry(order.codeExpiresAt)}
      </span>
      {order.isExpired && (
        <span className="rounded-full border border-default-200 px-1.5 leading-5 text-default-500">
          已过期
        </span>
      )}
    </p>
  </li>
)

interface Props {
  // 空态里「去商店看看」: 切回「商店」标签
  onBrowseShop: () => void
}

export const MyOrders = ({ onBrowseShop }: Props) => {
  const list = useKunPagedList<ShopOrderItem, ShopOrderQuery>({
    query: { page: 1, limit: SHOP_ORDER_PAGE_SIZE },
    getId: (order) => order.id,
    fetchPage: fetchShopOrderPage
  })
  const loading = list.status === 'loading'
  const pageCount = Math.max(1, Math.ceil(list.total / SHOP_ORDER_PAGE_SIZE))

  return (
    <div className="space-y-4">
      {/* 只装列表区 (见 KunListRegion): 分页放在外面 */}
      <KunListRegion>
        {loading ? (
          <KunLoading hint="正在获取我的物品..." className="py-16" />
        ) : list.status === 'error' ? (
          // 没读到不是「没有」: 不落到下面的空态
          <KunListError
            message={list.error ?? ''}
            onRetry={() => list.refresh()}
          />
        ) : list.items.length ? (
          <ul className="divide-y divide-default-200">
            {list.items.map((order) => (
              <ShopOrderRow key={order.id} order={order} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-default-500">还没有买过东西</p>
            <KunButton variant="flat" color="primary" onPress={onBrowseShop}>
              去商店看看
            </KunButton>
          </div>
        )}
      </KunListRegion>

      {pageCount > 1 && (
        <div className="flex justify-center">
          <KunPagination
            total={pageCount}
            page={list.query.page}
            onPageChange={list.setPage}
            isLoading={loading}
          />
        </div>
      )}
    </div>
  )
}
