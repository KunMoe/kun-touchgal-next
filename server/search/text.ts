// 写进索引的文本与查询词共用的规整: 两边都过 toSearchText 才对得上。它只影响召回, 卡片上的
// 文字来自 PG。规则一改全部文档的摘要都会变, 部署后的对账会重写整个索引; 重写完之前, 新写法的
// 查询匹配不到旧文档。
//
// 假名不交给引擎切词: 日文分词按上下文切, 同一个词在标题里与单独搜索时切得不一样 (「グリザイア」
// 「ランス」曾因此漏掉三到五成作品), 中文分词又把假名切成互不相干的单字。这里把假名逐字隔开,
// 查询侧再把连着的假名写成短语 (quoteKanaRuns), 等于按子串匹配, 切出来的词不取决于引擎版本与
// 语言设置。汉字与拉丁字母仍由引擎切, 语言见 settings.ts 的 localizedAttributes。

// 折叠之后剩下的假名: 平假名、迭代符与长音符
const KANA = '[\\u3041-\\u309f\\u30fc]'
const KANA_CHAR = new RegExp(KANA, 'g')
const KANA_RUN = new RegExp(`${KANA}(?: ${KANA})+`, 'g')

export const toSearchText = (text: string): string =>
  text
    // 半角片假名、分开写的浊点与全角字母先归成一种写法
    .normalize('NFKC')
    // 零宽空格、emoji 的变体选择符: 看不见, 却会把一个词拆成两段
    .replace(/\p{Default_Ignorable_Code_Point}+/gu, '')
    // 符号在引擎里要么是断开短语的硬分隔 (× ・ ！), 要么是必须命中的词 (☆ ♡ ～): 标题带着、
    // 搜索时没输入 (「恋シンアイ彼女」找「恋×シンアイ彼女」) 就对不上
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    // 片假名折成平假名: 引擎只在按日文切词时才折, 这里按中文切
    .replace(/[\u30a1-\u30f6\u30fd\u30fe]/g, (kana) =>
      String.fromCharCode(kana.charCodeAt(0) - 0x60)
    )
    .replace(KANA_CHAR, ' $& ')
    .replace(/ {2,}/g, ' ')
    .trim()

// 收 toSearchText 的输出。短语只取连着的假名, 不连上两边的汉字: 整段写成一个短语的话, 漏打助词
// (「魔王娘たち」找「魔王の娘たち」) 或换了语序 (「ランス戦国」) 就搜不到
export const quoteKanaRuns = (searchText: string): string =>
  searchText.replace(KANA_RUN, '"$&"')
