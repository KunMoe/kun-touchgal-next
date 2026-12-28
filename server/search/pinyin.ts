import { pinyin } from 'pinyin-pro'
import { sliceCodePoints } from '~/utils/text/unicode'

// 读音键: 中文名与别名按读音写成的键, 给「字打错了但读音对」(千恋万华 → 千恋＊万花) 与直接
// 打拼音 (tianminvyou) 的搜索用。平时的搜索不查它: 主查询一条都没有时,
// server/galgame/search.ts 才拿查询的键按整键相等再找一次。
//
// 写进索引的键与查询的键都出自 toUnits / toKey, 两边才对得上: 去掉符号与空白后连写, 汉字换成
// 不带声调的拼音 (ü 写成 v, 与输入法一致), 其余字母数字原样留着并转小写。标题里的符号与空格
// (千恋＊万花、甜蜜女友 2) 访客多半不打, 连写之后不用管它们。
//
// 键是过滤字段 (settings.ts 的 filterableAttributes), 不是检索字段: 给 searchableAttributes
// 加一项会改变全部查询的相关度分数 (attributeRank 按字段总数折算), query.ts 的阈值要重新校准。
// 实测加两个字段后 1.8% 的普通查询过阈的结果变了; 做成过滤字段, 13840 次查询的结果与分数
// 逐条相同。过滤只有整键相等, 所以「只打了标题的前几个字」靠文档那一侧把每个前缀都写成键。
//
// 读音由 pinyin-pro 按词定 (四重奏 chong、重装 zhong), 有多音字定错的 (相簿 读成 bo): 两边用
// 同一份词典, 所以换成同音字照样对得上, 直接打拼音 (xiangbu) 时对不上。升级 pinyin-pro 会改变
// 一部分键, 文档的摘要跟着变, 部署后的对账会重写这些文档。

const HAN = /\p{Script=Han}/u
// 假名、长音符与谚文: 带着它们的一段是日文或韩文, 不按拼音读
const NOT_CHINESE =
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u30fc]/u

// 两边都只取前 60 个码点: 每个前缀都是一个键, 不设上限的话一个长别名 (最长近 200 字) 要出
// 上百个; 60 个字母已经够分清标题
export const PINYIN_KEY_MAX_LENGTH = 60

const toSegments = (text: string): string[] =>
  text
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)

// 连写之后的读音单元: 一个汉字一个音节, 连着的其余字母数字算一个单元
const toUnits = (segments: readonly string[]): string[] =>
  pinyin(segments.join(''), {
    toneType: 'none',
    type: 'array',
    nonZh: 'consecutive',
    v: true
  }).map((unit) => unit.toLowerCase())

const toKey = (units: readonly string[]): string =>
  sliceCodePoints(units.join(''), PINYIN_KEY_MAX_LENGTH)

// 一组名字的读音键。名字按符号与空白分段, 从每个带汉字的段起、连到下一个带假名或谚文的段之前
// 是一串: 访客从哪一段打起都要对得上 (「AI：梦境档案 涅槃肇始」只打「梦境档案」), 第一段不带
// 汉字也算起点 (「9-nine-九次九日九重色」连着打)。带假名的段整段不要: 夹在假名中间的汉字是
// 日文词。
// 一串出这些键:
// - 两个单元起的每个前缀 (「甜蜜女友2」: tianmi、tianminv、tianminvyou、tianminvyou2)。只有
//   一个单元的前缀不出: 一个音节对得上的标题太多
// - 停在每个段尾的那一份, 照访客只打到这里时的样子重新转一遍: 连着的字母数字在段界上本来是断开
//   的 (「白色相簿2 Mini Afterstory」打到「白色相簿2」), 多音字的读音也跟着后面有没有字变
export const toPinyinKeys = (names: readonly string[]): string[] => {
  const keys = new Set<string>()
  for (const name of names) {
    const segments = toSegments(name)
    const foreign = segments.map((segment) => NOT_CHINESE.test(segment))
    segments.forEach((segment, start) => {
      if (foreign[start] || (start > 0 && !HAN.test(segment))) {
        return
      }
      const end = foreign.indexOf(true, start)
      const run = segments.slice(start, end === -1 ? undefined : end)

      const units = toUnits(run)
      for (let length = 2; length <= units.length; length++) {
        keys.add(toKey(units.slice(0, length)))
      }
      for (let stop = 1; stop <= run.length; stop++) {
        const head = run.slice(0, stop)
        if (head.some((part) => HAN.test(part))) {
          keys.add(toKey(toUnits(head)))
        }
      }
    })
  }
  return [...keys]
}

// 主查询没有结果时按读音再查一次用的键, 作品要每个都对得上。搜索框按空格把输入拆成几个关键词:
// - 每个词都带汉字: 一个词一个键, 不论先后
// - 有的词不带汉字 (「甜密女友 2」「tian mi nv you」): 全部词按输入的次序连成一个键。文档那一侧
//   不给「2」「tian」这样的短段单独出键, 一个词一个键就对不上。代价是拼音要照标题的次序连着打,
//   「wanhua qianlian」找不到《千恋＊万花》
// 返回 null 表示这次搜索没有可比的读音, 不重查:
// - 有排除的关键词: 排除的是那串字, 读音键里没有字可排除
// - 关键词带假名或谚文: 访客打的是日文或韩文
// - 关键词只有符号
export const toPhoneticQueryKeys = (
  includedKeywords: readonly string[],
  excludedKeywords: readonly string[]
): string[] | null => {
  if (
    excludedKeywords.length > 0 ||
    includedKeywords.some((keyword) => NOT_CHINESE.test(keyword))
  ) {
    return null
  }
  const words = includedKeywords
    .map(toSegments)
    .filter((segments) => segments.length > 0)
  if (words.length === 0) {
    return null
  }
  const groups = words.every((segments) =>
    segments.some((segment) => HAN.test(segment))
  )
    ? words
    : [words.flat()]
  return [...new Set(groups.map((segments) => toKey(toUnits(segments))))]
}
