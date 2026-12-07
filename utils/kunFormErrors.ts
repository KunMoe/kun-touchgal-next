// react-hook-form 的 errors 摊平成「路径 + 文案」的叶子, 再判哪一条没有界面出口 (T63)。
//
// 为什么要有「没有出口」这个判定: resolver 报出的错误只有被某个字段读走才看得见。请求体
// schema 里有表单不管的字段 (注入前为空的 captcha)、superRefine 报在别的路径上、数组元素
// 的错误落在 alias.0 —— 这些路径没人渲染时, 提交被校验拦下, 界面上却什么都不显示, 按钮像
// 是坏了 (08-09 登录表单的 P0)。useKunZodForm 把找不到出口的第一条用 toast 弹出来

export interface KunFieldErrorLeaf {
  path: string
  message: string
}

// zod 的 issue 都带 message; 万一没有, 也不能让这条错误消失
const KUN_FIELD_ERROR_FALLBACK = '请检查填写的内容'

// errors 的形状: 容器 (对象, 数组字段是带空洞的数组) 里按字段名嵌套, 叶子是 FieldError
// ({ type, message, ref })。叶子认 type 或 message 是字符串: resolver 给的叶子两者都有,
// setError(字段, { message }) 写进来的只有 message; 表单可以有名叫 type / message 的字段,
// 那时 errors.type 是一个对象, 不是字符串。数组自身的错误 (「至少一项」) 在元素也有错误时
// 被放到 <字段>.root, 路径按字段本身算。
// 叶子的 ref 指向 DOM 元素或 Controller 给的句柄: 认出叶子就不再往下走; 认不出的 (既没有
// type 也没有 message) 会走到 ref, 所以只进普通对象与数组, 不进 DOM 元素这类实例 ——
// 否则 input.type === 'text' 会被当成一条错误
const isContainer = (node: object) => {
  if (Array.isArray(node)) {
    return true
  }
  const proto: unknown = Object.getPrototypeOf(node)
  return proto === Object.prototype || proto === null
}

const collect = (node: unknown, path: string, leaves: KunFieldErrorLeaf[]) => {
  if (typeof node !== 'object' || node === null || !isContainer(node)) {
    return
  }
  const record = node as Record<string, unknown>
  if (typeof record.type === 'string' || typeof record.message === 'string') {
    leaves.push({
      path: path.endsWith('.root') ? path.slice(0, -'.root'.length) : path,
      message:
        typeof record.message === 'string' && record.message
          ? record.message
          : KUN_FIELD_ERROR_FALLBACK
    })
    return
  }
  for (const [key, child] of Object.entries(record)) {
    collect(child, path ? `${path}.${key}` : key, leaves)
  }
}

export const flattenKunFieldErrors = (errors: unknown): KunFieldErrorLeaf[] => {
  const leaves: KunFieldErrorLeaf[] = []
  collect(errors, '', leaves)
  return leaves
}

// name 自己或它下面的路径 (alias 管得到 alias.0)
const covers = (name: string, path: string) =>
  path === name || path.startsWith(`${name}.`)

// 一个字段的出口显示它自己或它下面的第一条错误
export const findKunFieldError = (
  leaves: readonly KunFieldErrorLeaf[],
  name: string
): KunFieldErrorLeaf | undefined =>
  leaves.find((leaf) => covers(name, leaf.path))

// inline 是界面上有出口的字段。第一条不归任何出口管的错误
export const firstKunUnboundError = (
  leaves: readonly KunFieldErrorLeaf[],
  inline: readonly string[]
): KunFieldErrorLeaf | undefined =>
  leaves.find((leaf) => !inline.some((name) => covers(name, leaf.path)))
