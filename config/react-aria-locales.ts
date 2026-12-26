import optimizeLocales from '@react-aria/optimize-locales-plugin'
import type { NextConfig } from 'next'

// react-aria 的组件各自静态导入一份 34 种语言的读屏文案, 用到它的分块每个都带着整份。站点的语言固定为
// zh-CN (app/providers.tsx 的 I18nProvider), 其余的在构建时裁掉: 官方插件按目录名与文件名
// (**/react-aria/**/xx-XX.mjs 一类) 匹配字典文件, 名单之外的换成 undefined。
//
// en-US 要留着: react-aria 找不到当前语言的文案时回落到它, I18nProvider 之外的 react-aria 组件跟浏览器
// 语言走, 遇上被裁掉的语言用的也是它; 连它也没有, 取文案就抛错。
//
// 上游挪了字典的位置, 匹配不到的文件会原样打进来, 构建不会报错。两处看着它: 随 pnpm test 跑的
// config/__tests__/react-aria-locales.test.ts 拿装着的包核对, 构建后的自检 (scripts/release/verify.ts)
// 在客户端分块里找没裁掉的字典。
//
// 只对 Turbopack 生效 (dev 与 build)。dev:webpack 不读这一段, 带着全部语言, 只是大一些。
// next.config.ts 引入 dotenv-check 带副作用, 规则独立成模块供测试断言
export const KUN_REACT_ARIA_LOCALES = ['zh-CN', 'en-US'] as const

export const kunReactAriaLocaleRules: NonNullable<
  NonNullable<NextConfig['turbopack']>['rules']
> = optimizeLocales.turbopack({ locales: KUN_REACT_ARIA_LOCALES }).rules
