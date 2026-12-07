// 「往列表里加一项」的规则 (T63), components/kun/form/KunListInput.tsx 与提交时并入残留输入的
// 表单共用。以前有六份拷贝: 有的先清空输入框再让父级判重 (重复的那一条输入就丢了), 有的遇到
// 重复保留输入。规则: 规范化后为空不加、与已有项相同不加, 只有加成了调用方才清空输入框

export type KunListAddResult =
  { ok: true; next: string[] } | { ok: false; reason: 'empty' | 'duplicate' }

const trim = (raw: string) => raw.trim()

// normalize 按字段传: 游戏别名与官网只去首尾空白 (默认), 标签 / 会社的别名与母品牌用
// utils/term/normalize.ts 的 aliasKey
export const addKunListItem = (
  values: readonly string[],
  raw: string,
  normalize: (raw: string) => string = trim
): KunListAddResult => {
  const item = normalize(raw)
  if (!item) {
    return { ok: false, reason: 'empty' }
  }
  if (values.includes(item)) {
    return { ok: false, reason: 'duplicate' }
  }
  return { ok: true, next: [...values, item] }
}
