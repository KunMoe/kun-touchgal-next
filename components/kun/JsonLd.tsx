import { kunInnerHtml } from '~/utils/kunInnerHtml'
import type { KunSafeHtml } from '~/types/content'

interface Props {
  // 由 utils/structuredData.ts 生成; null 表示这个页面没有可输出的
  data: Record<string, unknown> | null
}

// 写成子节点会被 React 转义 (引号变成 &quot;), 不再是合法的 JSON, 只能走 innerHTML。
// 作品名来自用户输入: 「<」一律写成 \u003c, 名字里的 </script> 就关不掉这个标签
export const KunJsonLd = ({ data }: Props) => {
  if (!data) {
    return null
  }

  const json = JSON.stringify(data).replace(/</g, '\\u003c') as KunSafeHtml
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={kunInnerHtml(json)}
    />
  )
}
