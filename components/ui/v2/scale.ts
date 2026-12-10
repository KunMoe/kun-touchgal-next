// v2 的刻度名 → Tailwind 4 自带的写法, 取值相同。分两种:
// - 有精确对应的自带名的换成自带名 (text-{tiny,small,medium,large} → text-xs / sm / base / lg 等)
// - 没有取值相同的自带名、但 v2 插件的规则只是一条读 --heroui-* 变量的声明, 且 v2 的合并配置本来就
//   认得它的 (shadow-{small,medium,large}、rounded-{small,medium,large}) 换成自带的变量写法
//   shadow-(--heroui-box-shadow-small)、rounded-(--heroui-radius-small) 等: 编译出来的声明逐字相同,
//   两种合并配置都把它归到阴影 / 圆角组, 调用点传的 shadow-none 之类才盖得过它。rounded-lg / xl 不算
//   取值相同: 它们写 rem, v2 写 px, 用户调大浏览器默认字号时会跟着变大
// 其余没有对应的 (opacity-{hover}、transition-{background}、animate-{shimmer}、bg-stripe-* 等) 保留
// v2 名。opacity-{hover} 也是一条变量声明, 但 v2 的合并配置不认得它 (调用点的 opacity-* 与它并存),
// 换成变量写法会改变调用点的合并结果, 所以不换。
//
// 为什么要换: 冻结的表也可能经 v3 的 tailwind-variants 合并, 那条路径用的是默认配置的
// tailwind-merge。默认配置不认识 v2 的刻度名, 会把 text-{small} 当成文字颜色、border-{medium} 当成
// 边框颜色、shadow-{small} 当成阴影颜色, 与同一串里真正的颜色类互相删掉。换成自带写法之后, 两种配置
// 都把它们归到正确的组。颜色名 (default、default-foreground、overlay 等) 不换: 不会加载 v3 的主题
// CSS, 它们仍是 v2 的含义。
//
// 这是 __tests__/tables.test.ts 的一份; 生成器 (不在仓库里) 自己另有一份, 测试拿这一份重新冻结主题包、
// 与生成器写出的表比对, 两份不一致时漂移核对变红 (与口味的前缀改写同样的安排)。每一对的取值 (经站点的
// 样式入口编译)、在 v2 合并配置里的分组也由 tables.test.ts 核对, 已知的差异在那里钉住:
// - text-*: 字号相同; 行高在元素自身上算出来相同, 但写法不同。v2 写绝对值 (1.25rem) 且不读
//   --tw-leading; 自带名写相对字号的比值, 并让 leading-* 优先。只有子元素换了字号而没写行高
//   (继承到的行高不同), 或者带断点 / 状态前缀的字号与不带前缀的 leading-* 同时出现时
//   (v2 是前缀的字号胜出, 自带名是 leading 胜出), 结果才会不同
// - backdrop-opacity-{disabled}: v2 的合并配置不认得它, 调用点传的 backdrop-opacity-* 与它并存;
//   backdrop-opacity-50 会被调用点的 backdrop-opacity-* 盖掉 (表里没有与它冲突的类, 回放不受影响)
//
// v2 名拼出来写 (注释里也写成花括号的形式): 这个文件在 Tailwind 的源码扫描范围里, 字面量会让站点的
// CSS 多出这些 v2 名的规则。自带写法本来就在表里, 照常写
const v2 = (root: string, size: string) => root + size

export const V2_STOCK_SCALE: readonly (readonly [string, string])[] = [
  [v2('text-', 'tiny'), 'text-xs'],
  [v2('text-', 'small'), 'text-sm'],
  [v2('text-', 'medium'), 'text-base'],
  [v2('text-', 'large'), 'text-lg'],
  [v2('rounded-', 'small'), 'rounded-(--heroui-radius-small)'],
  [v2('rounded-', 'medium'), 'rounded-(--heroui-radius-medium)'],
  [v2('rounded-', 'large'), 'rounded-(--heroui-radius-large)'],
  [v2('border-', 'small'), 'border'],
  [v2('border-', 'medium'), 'border-2'],
  [v2('border-', 'large'), 'border-3'],
  [v2('shadow-', 'small'), 'shadow-(--heroui-box-shadow-small)'],
  [v2('shadow-', 'medium'), 'shadow-(--heroui-box-shadow-medium)'],
  [v2('shadow-', 'large'), 'shadow-(--heroui-box-shadow-large)'],
  [v2('opacity-', 'disabled'), 'opacity-50'],
  [v2('backdrop-opacity-', 'disabled'), 'backdrop-opacity-50'],
  [v2('h-', 'divider'), 'h-px'],
  [v2('w-', 'divider'), 'w-px']
]

const DIRECT = new Map<string, string>(V2_STOCK_SCALE)

// 带边 / 角的圆角 (rounded-t-{small} 等) 按不带边的那一对换, 取值相同。带边的边框宽度
// (border-b-{medium}) 刻意不换: v2 的合并配置只认不带边的 border-{small,medium,large}, 把带边的当成
// 那条边的颜色, 同一串里后面再出现边框颜色 (border-default-200) 时 v2 运行时会把它删掉 (underlined
// 的 input / select 就是这样, v2 实际渲染出来没有这个类)。换成带边的 2px 宽度类之后合并认得它是
// 宽度、不再删, 渲染结果就与 v2 不同了。默认配置同样把它当颜色, 两种合并结果一致
const SIDED =
  /^rounded-([trblse]|tl|tr|bl|br|ss|se|es|ee)-(small|medium|large)$/

// 只换工具类名本身 (变体前缀与 ! 由调用方拆掉)
export const toStockScale = (utility: string) => {
  const direct = DIRECT.get(utility)
  if (direct) {
    return direct
  }
  const sided = SIDED.exec(utility)
  const base = sided && DIRECT.get(utility.replace(`-${sided[1]}-`, '-'))
  if (sided && base) {
    const dash = base.indexOf('-')
    return `${base.slice(0, dash)}-${sided[1]}${base.slice(dash)}`
  }
  return utility
}

// 任意变体里按类名选中别的元素的写法 (button 组的 [&+.border-{medium}.border-default]:ms-…) 引用的
// 也是刻度名, 一起换, 否则换名之后这个选择器再也匹配不上。换成变量写法的名字带括号, 不能原样写进
// 类选择器, 遇到就报错 (现在的表里没有)
export const toStockScaleInSelector = (prefix: string) =>
  prefix.replace(/\.([a-z][\w-]*)/g, (_whole, name: string) => {
    const stock = toStockScale(name)
    if (!/^[\w-]+$/.test(stock)) {
      throw new Error(
        `选择器里的 .${name} 换成 ${stock} 之后不是合法的类选择器`
      )
    }
    return `.${stock}`
  })
