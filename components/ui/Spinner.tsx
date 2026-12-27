import { v2Slots } from './v2/engine'
import { v2Spinner } from './v2/spinner.gen'

// HeroUI 2.8.1 的 Spinner (default 变体: 两层圆环) 的元素与类名, 动画的关键帧在冻结的主题层
// styles/heroui-v2-theme.css 里。纯元素、没有 hook, 不带 'use client': 服务端组件直接渲染。
// 只收调用点用到的取值 (站点只有 primary / lg; current / sm 是 KunButton 在途时的那一个)
export type KunSpinnerSize = 'sm' | 'md' | 'lg'
export type KunSpinnerColor = 'primary' | 'current'

interface SpinnerProps {
  size?: KunSpinnerSize
  color?: KunSpinnerColor
}

// 与 v2 一样只把调用点写了的轴交给主题函数, 没写的取主题的缺省 (md、primary)
export const kunSpinnerSlots = ({ size, color }: SpinnerProps) =>
  v2Slots(v2Spinner, { size, color })

// 两层圆环: 独立的 Spinner 与 KunButton 在途时的指示共用
export const KunSpinnerRings = ({
  slots
}: {
  slots: ReturnType<typeof kunSpinnerSlots>
}) => (
  <div className={slots.wrapper}>
    <i className={slots.circle1} />
    <i className={slots.circle2} />
  </div>
)

// 纯装饰, 对读屏隐藏: 「在加载」由旁边的文字或所在的控件说明。v2 把名字写在没有 role 的 div 上,
// ARIA 不许给它命名, 读屏也不读。KunButton 在途时的读屏名在它自己的 progressbar 上
export const Spinner = (props: SpinnerProps) => {
  const slots = kunSpinnerSlots(props)
  return (
    <div aria-hidden="true" className={slots.base}>
      <KunSpinnerRings slots={slots} />
    </div>
  )
}
