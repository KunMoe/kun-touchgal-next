import { describe, expect, it } from 'vitest'
import {
  PINYIN_KEY_MAX_LENGTH,
  toPhoneticQueryKeys,
  toPinyinKeys
} from '~/server/search/pinyin'

// 查询的键只有一个关键词时取它
const queryKey = (keyword: string) => toPhoneticQueryKeys([keyword], [])?.[0]

describe('toPinyinKeys', () => {
  it('连写、不带声调、小写; 标题里的符号不留', () => {
    expect(toPinyinKeys(['千恋＊万花'])).toEqual([
      'qianlian',
      'qianlianwan',
      'qianlianwanhua',
      'wanhua'
    ])
  })

  it('ü 写成 v, 与输入法一致; 数字原样跟在后面', () => {
    expect(toPinyinKeys(['甜蜜女友2+'])).toEqual([
      'tianmi',
      'tianminv',
      'tianminvyou',
      'tianminvyou2'
    ])
    expect(toPinyinKeys(['绿色旅行'])).toContain('lvselvxing')
  })

  it('繁体与简体是同一个键', () => {
    expect(toPinyinKeys(['緣之空'])).toEqual(toPinyinKeys(['缘之空']))
    expect(toPinyinKeys(['戀愛'])).toEqual(['lianai'])
  })

  it('全角字母与大写归成一种写法', () => {
    expect(toPinyinKeys(['Ｆａｔｅ／新章'])).toEqual(
      toPinyinKeys(['fate 新章'])
    )
    expect(toPinyinKeys(['Fate/新章 CCC'])).toEqual([
      'fatexin',
      'fatexinzhang',
      'fatexinzhangccc',
      'xinzhang',
      'xinzhangccc'
    ])
  })

  it('多音字按词定读音', () => {
    expect(toPinyinKeys(['四重奏'])).toContain('sichongzou')
    expect(toPinyinKeys(['重装'])).toEqual(['zhongzhuang'])
  })

  // 一个音节对得上的标题太多
  it('只有一个单元的前缀不出键', () => {
    const keys = toPinyinKeys(['魔法使之夜'])

    expect(keys).not.toContain('mo')
    expect(keys).toEqual(['mofa', 'mofashi', 'mofashizhi', 'mofashizhiye'])
  })

  it('从每个带汉字的段起各出一串: 只打后半个标题也对得上', () => {
    const keys = toPinyinKeys(['AI：梦境档案 涅槃肇始'])

    expect(keys).toContain('aimengjingdanganniepanzhaoshi')
    expect(keys).toContain('mengjingdangan')
    expect(keys).toContain('niepanzhaoshi')
  })

  it('第一段不带汉字也算起点, 但不单独出键', () => {
    const keys = toPinyinKeys(['9-nine-九次九日九重色'])

    expect(keys).toContain('9ninejiucijiurijiuchongse')
    expect(keys).toContain('jiucijiurijiuchongse')
    expect(keys).not.toContain('9')
    expect(keys).not.toContain('9nine')
    expect(keys).not.toContain('nine')
  })

  // 连着的字母数字是一个单元, 段界本来把它们断开了
  it('停在段尾的那一份也出键', () => {
    const keys = toPinyinKeys(['白色相簿2 Mini Afterstory'])

    expect(keys).toContain(queryKey('白色相簿2'))
    expect(keys).toContain(queryKey('白色相簿2 Mini Afterstory'))
  })

  it('只有一个汉字的段照样出键', () => {
    expect(toPinyinKeys(['恋 ～こい～'])).toEqual(['lian'])
  })

  it('带假名或谚文的段整段不要, 一串在它之前结束', () => {
    // 夹在假名中间的「隣」「昨日」是日文词
    expect(toPinyinKeys(['東京封鎖～キミが隣にいた昨日～'])).toEqual([
      'dongjing',
      'dongjingfeng',
      'dongjingfengsuo'
    ])
    expect(toPinyinKeys(['サクラノ詩'])).toEqual([])
    expect(toPinyinKeys(['魔法使いの夜'])).toEqual([])
    expect(toPinyinKeys(['ｻｸﾗﾉ詩'])).toEqual([])
    expect(toPinyinKeys(['千恋 천련'])).toEqual(['qianlian'])
  })

  // 「中文名 - 日文名」写在一起的条目: 假名之后的中文段另起一串
  it('假名段之后的中文段另起一串', () => {
    expect(toPinyinKeys(['くりくり ～我的偶像～ ABC'])).toEqual([
      'wode',
      'wodeou',
      'wodeouxiang',
      'wodeouxiangabc'
    ])
  })

  it('没有汉字的名字不出键', () => {
    expect(toPinyinKeys(['CLANNAD', 'Summer Pockets', '9-nine-', '☆'])).toEqual(
      []
    )
    expect(toPinyinKeys([])).toEqual([])
    expect(toPinyinKeys([''])).toEqual([])
  })

  it('几个名字的键合在一起, 相同的只留一份', () => {
    expect(toPinyinKeys(['缘之空', '緣之空', '悠之空'])).toEqual([
      'yuanzhi',
      'yuanzhikong',
      'youzhi',
      'youzhikong'
    ])
  })

  it('长名字: 每个键不超过上限, 超出的前缀并成一个', () => {
    const name = '住在像孤岛一样的岛上的作为贫乳该怎么办才好呢'.repeat(8)
    const keys = toPinyinKeys([name])

    expect(Math.max(...keys.map((key) => [...key].length))).toBe(
      PINYIN_KEY_MAX_LENGTH
    )
    // 176 个字只出二十来个键
    expect(keys.length).toBeLessThan(30)
  })

  // 引擎拒收带孤立代理的请求体: 截断不能落在代理对中间
  it('截断按码点, 结果恒为 well-formed', () => {
    const keys = toPinyinKeys([`恋${'𠮷'.repeat(80)}`])

    expect(keys.length).toBeGreaterThan(0)
    for (const key of keys) {
      expect(key.isWellFormed(), key).toBe(true)
    }
  })
})

describe('toPhoneticQueryKeys', () => {
  it.each([
    ['千恋万华', '千恋＊万花'],
    ['缘之恐', '缘之空'],
    ['魔女的夜晏', '魔女的夜宴'],
    ['亚托利', '亚托莉 -我挚爱的时光-'],
    ['甜密女友', '甜蜜女友2'],
    ['苍之比方', '苍之彼方的四重奏'],
    ['四虫奏', '苍之彼方 四重奏'],
    ['梦境挡案', 'AI：梦境档案 涅槃肇始']
  ])('同音错字「%s」对得上《%s》的键', (typed, title) => {
    expect(toPinyinKeys([title])).toContain(queryKey(typed))
  })

  it.each([
    ['tianminvyou', '甜蜜女友'],
    ['TianMiNvYou', '甜蜜女友'],
    ['ｑｉａｎｌｉａｎｗａｎｈｕａ', '千恋＊万花'],
    ['xiarikoudai', '夏日口袋 -REFLECTION BLUE-']
  ])('直接打拼音「%s」对得上《%s》的键', (typed, title) => {
    expect(toPinyinKeys([title])).toContain(queryKey(typed))
  })

  // 整键相等: 读音不同、或只对上半个音节的不算
  it.each([
    ['天气预报', '甜蜜女友'],
    ['千恋万', '千年万花'],
    ['xian', '想要传达给你的爱恋'],
    ['qlwh', '千恋＊万花']
  ])('「%s」对不上《%s》', (typed, title) => {
    expect(toPinyinKeys([title])).not.toContain(queryKey(typed))
  })

  // 搜索框按空格把输入拆成几个关键词
  it.each([
    ['tian mi nv you', '甜蜜女友'],
    ['qianlian wanhua', '千恋＊万花'],
    ['9nine jiuci', '9-nine-九次九日九重色'],
    ['甜密女友 2', '甜蜜女友2+'],
    ['鸣运石之门 0', '命运石之门 0'],
    ['白色象簿 2 Mini', '白色相簿2 Mini Afterstory'],
    ['千恋 万华', '千恋＊万花'],
    ['万华 千恋', '千恋＊万花']
  ])('带空格的「%s」对得上《%s》的键', (typed, title) => {
    const keys = toPhoneticQueryKeys(typed.split(' '), [])

    expect(keys).not.toBeNull()
    expect(toPinyinKeys([title])).toEqual(expect.arrayContaining(keys ?? []))
  })

  it('有的词不带汉字: 全部词按次序连成一个键', () => {
    expect(toPhoneticQueryKeys(['甜密', '女友', '2'], [])).toEqual([
      'tianminvyou2'
    ])
    expect(toPhoneticQueryKeys(['tian', 'mi', 'nv', 'you'], [])).toEqual([
      'tianminvyou'
    ])
  })

  it('每个词都带汉字: 一个词一个键, 相同的只留一份', () => {
    expect(toPhoneticQueryKeys(['千恋', '万华', '万花'], [])).toEqual([
      'qianlian',
      'wanhua'
    ])
  })

  it('只有符号的关键词略过', () => {
    expect(toPhoneticQueryKeys(['千恋万华', '☆'], [])).toEqual([
      'qianlianwanhua'
    ])
    // 不算「不带汉字的词」, 其余的词照样一个词一个键
    expect(toPhoneticQueryKeys(['万华', '☆', '千恋'], [])).toEqual([
      'wanhua',
      'qianlian'
    ])
  })

  it.each([
    ['有排除的关键词', ['千恋万华'], ['体验版']],
    ['带平假名', ['さくら'], []],
    ['带片假名', ['千恋', 'サクラ'], []],
    ['带长音符', ['ー'], []],
    ['带谚文', ['천련'], []],
    ['只有符号', ['☆', '！！'], []],
    ['没有关键词', [], []]
  ] satisfies [string, string[], string[]][])(
    '%s: 没有可比的读音',
    (_, included, excluded) => {
      expect(toPhoneticQueryKeys(included, excluded)).toBeNull()
    }
  )

  it('超长的输入与文档一样只取前面一段, 仍然对得上', () => {
    const title = '住在像孤岛一样的岛上的作为贫乳该怎么办才好呢'.repeat(3)
    const key = queryKey(title)

    expect([...(key ?? '')].length).toBe(PINYIN_KEY_MAX_LENGTH)
    expect(toPinyinKeys([title])).toContain(key)
  })
})
