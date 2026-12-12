import { SHOP_LIMITS } from '~/constants/shop'

// 后台导入兑换码时那段文本的解析: 一行一个, 去首尾空白、丢空行。纯函数, 后台表单的预览与
// 服务端的导入共用。
// 结果去重并按码元升序排好: 两次有交集的导入以同样的顺序去碰唯一索引, 不会互等
export type ShopCodeLines =
  | { ok: true; codes: string[]; submitted: number }
  | { ok: false; message: string }

// 可见的 ASCII, 不含空格: 兑换码要原样抄进别的网站, 全角字符与夹在中间的空格多半是粘贴事故
const CODE_PATTERN = new RegExp(`^[\\x21-\\x7E]{1,${SHOP_LIMITS.codeMax}}$`)

export const parseShopCodeLines = (text: string): ShopCodeLines => {
  const codes = new Set<string>()
  let submitted = 0

  const lines = text.split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const code = lines[index].trim()
    if (!code) {
      continue
    }
    if (!CODE_PATTERN.test(code)) {
      return {
        ok: false,
        message: `第 ${index + 1} 行: 兑换码只能是 1～${SHOP_LIMITS.codeMax} 个英文字母、数字或符号, 中间不能有空格`
      }
    }
    submitted++
    if (submitted > SHOP_LIMITS.importLinesMax) {
      return {
        ok: false,
        message: `一次最多导入 ${SHOP_LIMITS.importLinesMax} 个兑换码`
      }
    }
    codes.add(code)
  }

  if (submitted === 0) {
    return { ok: false, message: '没有可导入的兑换码' }
  }

  return { ok: true, codes: [...codes].sort(), submitted }
}
