import { Copy } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { copyShopCode } from './copyCode'
import type { Ref } from 'react'

interface Props {
  code: string
  // 读屏名, 要说清复制的是什么 (「复制兑换码」); 只写码属于谁, 不写码本身
  label: string
  ref?: Ref<HTMLButtonElement>
}

export const ShopCopyCodeButton = ({ code, label, ref }: Props) => (
  <KunButton
    ref={ref}
    size="sm"
    variant="flat"
    color="primary"
    aria-label={label}
    startContent={<Copy className="size-4" />}
    className="shrink-0"
    onPress={() => copyShopCode(code)}
  >
    复制
  </KunButton>
)
