import toast from 'react-hot-toast'

// 复制兑换码。提示里不带码本身 (utils/kunCopy.ts 会把复制的内容写进 toast, 这里不用它):
// toast 会经 live region 播报, 兑换码不该被读出来或留在通知区里。
// 没有剪贴板 API (非安全上下文) 或写入被拒时提示手动复制: 码在页面上是可选中的文字
export const SHOP_COPY_SUCCESS = '兑换码已复制'
export const SHOP_COPY_FAILURE = '复制失败, 请手动选中兑换码复制'

export const copyShopCode = (code: string) => {
  if (!('clipboard' in navigator)) {
    toast.error(SHOP_COPY_FAILURE)
    return
  }
  navigator.clipboard.writeText(code).then(
    () => toast.success(SHOP_COPY_SUCCESS),
    () => toast.error(SHOP_COPY_FAILURE)
  )
}
