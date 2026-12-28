import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import postcss from 'postcss'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// 视频播放器 (../video/KunVideoPlayer.tsx) 是 Video.js 10 的 Neutral 皮肤, 界面整个由 @videojs/react 提供,
// 本站只经它公开的入口定制。下面几条是这种用法靠着的前提: 哪一条不成立播放器都照常能播, 只是悄悄走样
// (夹进英文、被正文规则排乱、品牌色失效、多出站外地址), 所以只能在这里拦。
//
// 升级 @videojs/react 之后这里变红: 逐条看是哪个前提变了, 改掉依赖它的那一处, 再来改这里的登记;
// 然后照 .claude/rules/video-player.md 的清单在浏览器里冒烟 (没有 DOM 测试层)
const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const require = createRequire(join(root, 'package.json'))

const PLAYER =
  'components/kun/milkdown/plugins/components/video/KunVideoPlayer.tsx'
const playerSource = read(PLAYER)
const playerImports = [
  ...playerSource.matchAll(/(?:\bfrom\s*|\bimport\s*)'(@videojs\/[^']+)'/g)
].map(([, specifier]) => specifier)

describe('Video.js 的版本', () => {
  // 皮肤内部的元素与样式每个小版本都可能变, 点击占位 (server/render/remarkKunVideo.ts) 又是照着它的
  // 样子画的: 升级要是一次有意的改动, 不随 `pnpm update` 漂移
  it('@videojs/react 钉在精确版本, 装着的就是那一版', () => {
    const declared = JSON.parse(read('package.json')).dependencies[
      '@videojs/react'
    ]
    const installed = JSON.parse(
      read('node_modules/@videojs/react/package.json')
    ).version

    expect(declared).toMatch(/^\d+\.\d+\.\d+$/)
    expect(installed).toBe(declared)
  })
})

describe('皮肤的样式表', () => {
  const stylesheets = playerImports.filter((specifier) =>
    specifier.endsWith('.css')
  )
  const skinCss = () => readFileSync(require.resolve(stylesheets[0]), 'utf8')

  it('播放器只导入一份皮肤样式表, 与它用的皮肤组件是同一套', () => {
    expect(stylesheets).toEqual(['@videojs/react/video/neutral-skin.css'])
    expect(playerSource).toMatch(/<NeutralVideoSkin\b/)
  })

  // styles/video-player.css 的复位 (all: revert-layer) 把播放器里的若干元素退回「分层的结果」。皮肤要是有
  // 不分层的规则落在这些元素上, 会被一并退掉
  it('整份写在 @layer 里: 顶层只有 @layer 与 @property', () => {
    const kinds = new Set(
      postcss
        .parse(skinCss())
        .nodes.map((node) =>
          node.type === 'atrule' ? `@${node.name}` : node.type
        )
    )

    expect([...kinds].sort()).toEqual(['@layer', '@property'])
  })

  it('不带外部资源: 没有 @import、@font-face 与 url()', () => {
    expect(skinCss()).not.toMatch(/@import|@font-face|url\(/)
  })

  // 品牌色、字体、焦点环是经这几个公开的变量交给皮肤的; 上游改了名字, 赋值就落空, 而页面不会报错
  it('认 styles/video-player.css 里赋值的每一个 --media-* 变量', () => {
    const assigned = new Set<string>()
    postcss.parse(read('styles/video-player.css')).walkDecls((decl) => {
      if (decl.prop.startsWith('--media-')) {
        assigned.add(decl.prop)
      }
    })
    expect([...assigned].sort()).toEqual([
      '--media-accent-color',
      '--media-accent-text-color',
      '--media-focus-ring-color',
      '--media-font-family'
    ])

    const css = skinCss()
    expect(
      [...assigned].filter((name) => !css.includes(`var(${name}`))
    ).toEqual([])
  })
})

describe('界面文字', () => {
  const flatten = (value: object, prefix = ''): string[] =>
    Object.entries(value).flatMap(([key, child]) =>
      typeof child === 'object' && child !== null
        ? flatten(child, `${prefix}${key}.`)
        : [`${prefix}${key}`]
    )

  it('播放器把 zh-CN 的语言包登记进包里, 并指名用它', () => {
    expect(playerImports).toContain(
      '@videojs/react/i18n/locales/zh-CN/register'
    )
    expect(playerSource).toMatch(/<I18nProvider locale="zh-CN">/)
  })

  // 语言包缺的短语回落成英文: 上游新增了控件而 zh-CN 还没跟上时, 用 I18nProvider 的 translations 补
  it('zh-CN 的语言包盖住每一条英文短语', async () => {
    const { default: en } = await import('@videojs/react/i18n/locales/en')
    const { default: zhCN } = await import('@videojs/react/i18n/locales/zh-CN')
    const translated = new Set(flatten(zhCN))

    expect(flatten(en).length).toBeGreaterThan(50)
    expect(flatten(en).filter((key) => !translated.has(key))).toEqual([])
  })
})

describe('播放器不带站外地址', () => {
  // 从播放器的导入出发, 沿 @videojs/* 包内的静态与动态导入走到底 (摇树之前的全集), 收集代码里字符串
  // 字面量写着的主机名 (注释不算)。Plyr 当年默认向 cdn.plyr.io 取图标与空白视频, 换播放器不能把这类
  // 请求带回来; 表里每一项都写明它为什么不是一次请求
  const KNOWN_HOSTS: Record<string, string> = {
    // 右键菜单末尾「Video.js + 版本号」那一项的链接, 访客点了才打开; 另一处是 <video> 的缺省回退内容里的
    // 求助链接, KunVideoPlayer 用 fallback={null} 去掉了
    'videojs.org': '链接',
    // 图标的 xmlns
    'www.w3.org': '命名空间',
    // 定时元数据 (emsg) 的方案标识, 只拿来比对
    'aomedia.org': '标识符',
    // 识别与规整音频平台的来源地址, 只有来源是这些平台时才走到, <Video> 用不上
    'soundcloud.com': '来源识别',
    'www.mixcloud.com': '来源识别',
    // 给没写协议的来源补 https:// 的模板
    '': '模板'
  }

  const collectHosts = () => {
    const seen = new Set<string>()
    const queue: string[] = []
    const hosts = new Set<string>()

    const visit = (specifier: string, from: string) => {
      const file = specifier.startsWith('.')
        ? resolve(dirname(from), specifier)
        : specifier.startsWith('@videojs/')
          ? createRequire(from).resolve(specifier)
          : null
      if (file && !seen.has(file)) {
        seen.add(file)
        queue.push(file)
      }
    }

    const scan = (file: string) => {
      const walk = (node: ts.Node) => {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          visit(node.moduleSpecifier.text, file)
          return
        }
        if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments[0] &&
          ts.isStringLiteralLike(node.arguments[0])
        ) {
          visit(node.arguments[0].text, file)
        }
        if (
          ts.isStringLiteralLike(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node) ||
          ts.isJsxText(node)
        ) {
          for (const [, host] of node.text.matchAll(
            /https?:\/\/([^\s/"'`<>?#]*)/g
          )) {
            hosts.add(host)
          }
        }
        ts.forEachChild(node, walk)
      }
      walk(
        ts.createSourceFile(
          file,
          readFileSync(file, 'utf8'),
          ts.ScriptTarget.Latest,
          false,
          ts.ScriptKind.JS
        )
      )
    }

    for (const specifier of playerImports) {
      visit(specifier, join(root, PLAYER))
    }
    for (let file = queue.pop(); file; file = queue.pop()) {
      if (/\.[cm]?js$/.test(file)) {
        scan(file)
      }
    }
    return { hosts, files: seen.size }
  }

  it('包里字面写着的主机名都在登记表里', () => {
    const { hosts, files } = collectHosts()

    // 走到了皮肤、core 与 media 几个包里, 不是停在入口
    expect(files).toBeGreaterThan(300)
    expect([...hosts].sort()).toEqual(Object.keys(KNOWN_HOSTS).sort())
  })

  it('<video> 的缺省回退内容 (指向 videojs.org 的英文求助链接) 被去掉了', () => {
    expect(playerSource).toMatch(/\bfallback=\{null\}/)
  })
})
