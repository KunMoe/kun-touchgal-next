import { describe, expect, it } from 'vitest'
import { quoteKanaRuns, toSearchText } from '~/server/search/text'

describe('toSearchText', () => {
  it('假名逐字隔开, 汉字与拉丁字母原样留给引擎切词', () => {
    expect(toSearchText('お兄ちゃんのお世話係')).toBe(
      'お 兄 ち ゃ ん の お 世話係'
    )
    expect(toSearchText('ToHeart2 魔女的夜宴')).toBe('ToHeart2 魔女的夜宴')
  })

  it('片假名折成平假名, 长音符与迭代符留着', () => {
    expect(toSearchText('サーバー')).toBe(toSearchText('さーばー'))
    expect(toSearchText('ヴァンパイア')).toBe('ゔ ぁ ん ぱ い あ')
    expect(toSearchText('ヶヽヾ')).toBe('ゖ ゝ ゞ')
  })

  it('半角片假名、分开写的浊点、全角字母归成一种写法', () => {
    expect(toSearchText('ｸﾞﾘｻﾞｲｱ')).toBe(toSearchText('グリザイア'))
    expect(toSearchText('グリザイア'.normalize('NFD'))).toBe(
      toSearchText('グリザイア')
    )
    expect(toSearchText('ＷＨＩＴＥ ＡＬＢＵＭ２')).toBe('WHITE ALBUM2')
  })

  it.each([
    ['恋×シンアイ彼女', '恋シンアイ彼女'],
    ['らき☆すた', 'らきすた'],
    ['ゲーム・オブ・クイーン！', 'ゲームオブクイーン'],
    ['カミカゼ♡エクスプローラー', 'カミカゼエクスプローラー'],
    ['～さくら～', 'さくら']
  ])('标题带符号、搜索时没输入: %s', (title, typed) => {
    expect(toSearchText(title)).toBe(toSearchText(typed))
  })

  it('符号换成空格, 不把两边的词粘在一起', () => {
    expect(toSearchText('Steins;Gate')).toBe('Steins Gate')
    expect(toSearchText('"ATRI -My Dear Moments-"')).toBe(
      'ATRI My Dear Moments'
    )
  })

  it('看不见的字符直接去掉, 不把一个词拆成两段', () => {
    expect(toSearchText('Fe\u200btish')).toBe('Fetish')
    expect(toSearchText('ネコ♥\ufe0fコイ')).toBe('ね こ こ い')
  })

  it('没有字母、数字与文字的串规整成空串', () => {
    expect(toSearchText('☆♡～！"-')).toBe('')
    expect(toSearchText('')).toBe('')
  })

  it('规整过的文本再过一遍不变', () => {
    for (const text of [
      'グリザイアの果実 -LE FRUIT DE LA GRISAIA-',
      '天使☆騒々 RE-BOOT!',
      'ｸﾞﾘｻﾞｲｱ ゛ ㈱ Ⅱ',
      'ช่วยชีวิต'
    ]) {
      const once = toSearchText(text)
      expect(toSearchText(once)).toBe(once)
    }
  })
})

describe('quoteKanaRuns', () => {
  const quoted = (text: string) => quoteKanaRuns(toSearchText(text))

  it('连着的两个以上假名写成短语', () => {
    expect(quoted('グリザイア')).toBe('"ぐ り ざ い あ"')
    expect(quoted('戦国ランス10')).toBe('戦国 "ら ん す" 10')
    expect(quoted('お兄ちゃん')).toBe('お 兄 "ち ゃ ん"')
  })

  it('单个假名不成短语, 没有假名的文本不变', () => {
    expect(quoted('女の子')).toBe('女 の 子')
    expect(quoted('魔女的夜宴 Sanoba Witch')).toBe('魔女的夜宴 Sanoba Witch')
  })
})
