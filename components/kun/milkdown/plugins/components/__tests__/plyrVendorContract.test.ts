import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Plyr 的默认配置里有两项指向 cdn.plyr.io: iconUrl (图标精灵, 跨源时取回来用 innerHTML 注入页面)
// 与 blankVideo (销毁播放器时换给 <video> 的地址)。KunPlyr 把前者指到自托管在 public/plyr/ 的
// 那一份, 把后者置空, 页面不向第三方发请求。少了哪一项播放器都照常能用, 所以只能在这里拦。
//
// 升级 plyr 之后这里变红: 精灵对不上, 就把包里的 dist/plyr.svg 重新复制到 public/plyr/;
// 包里多出了指向 cdn.plyr.io 的默认值, 先在 KunPlyr 里把它改掉, 再来改这里的名单
const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path))

const kunPlyrSource = read(
  'components/kun/milkdown/plugins/components/video/Plyr.tsx'
).toString('utf8')
const kunPlyrOption = (name: string) =>
  new RegExp(`\\b${name}: '([^']*)'`).exec(kunPlyrSource)?.[1]

describe('Plyr 不向 cdn.plyr.io 发请求', () => {
  it('包里指向 cdn.plyr.io 的默认值只有 KunPlyr 改掉的那两项', () => {
    // 浏览器加载的是 exports 的 import 条件指向的这一份
    const dist = read('node_modules/plyr/dist/plyr.mjs').toString('utf8')
    const defaults = [
      ...dist.matchAll(/(\w+): "https:\/\/cdn\.plyr\.io[^"]*"/g)
    ].map(([, name]) => name)

    expect(defaults.sort()).toEqual(['blankVideo', 'iconUrl'])
    // 不以「键: 值」形式出现的引用也算
    expect(dist.match(/cdn\.plyr\.io/g)).toHaveLength(defaults.length)
  })

  it('图标精灵取本站 public/plyr/ 下的那一份, 与包里的逐字节相同', () => {
    expect(kunPlyrOption('iconUrl')).toBe('/plyr/plyr.svg')
    expect(
      read('public/plyr/plyr.svg').equals(
        read('node_modules/plyr/dist/plyr.svg')
      ),
      'public/plyr/plyr.svg 与 node_modules/plyr/dist/plyr.svg 不一致'
    ).toBe(true)
  })

  it('销毁播放器时不去取空白视频', () => {
    expect(kunPlyrOption('blankVideo')).toBe('')
  })
})
