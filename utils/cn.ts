import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'
import { v2TwMergeConfig } from '~/components/ui/v2/merge'

// 默认配置不认识 HeroUI v2 的 text-small / border-small 等, 会把它们当成颜色类删掉。
// 配置取冻结在 components/ui/v2/merge.ts 的那一份 (HeroUI 的主题包已删, 那里是唯一的来源);
// 实例单独建一个, 不与类名表的解析器共用缓存
const twMerge = extendTailwindMerge({ extend: v2TwMergeConfig })

export const cn = (...inputs: ClassValue[]) => {
  return twMerge(clsx(inputs))
}
