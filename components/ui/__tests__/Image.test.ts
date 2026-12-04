import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KunImage } from '../Image'
import type { KunImageProps } from '../Image'

// 内容图 SSR 即可见、不带 loading 这两条规则由 KunImage 一处给出 (理由在 Image.tsx 的注释)。
// 这里断言的是经 HeroUI 2.8.1 的 image() 与 twMerge 合并之后落在 <img> 上的结果: 升级后变红,
// 先判断 img slot 是否还以 opacity-0 起步, 不要放宽断言。逐个调用点的集成用例在
// components/__tests__/ssr-image-visible.test.ts
const src = 'https://example.com/patch/1/banner/banner.avif'

const render = (props: Partial<KunImageProps> = {}) =>
  renderToString(createElement(KunImage, { alt: 'kun', src, ...props }))

const imgOf = (html: string) => {
  const img = html.match(/<img\b[^>]*>/)?.[0]
  expect(img, '未渲染出 img').toBeDefined()
  return img!
}

const tokensOf = (html: string) =>
  imgOf(html)
    .match(/class="([^"]*)"/)![1]
    .split(/\s+/)

describe('KunImage', () => {
  it.each([
    ['带外层容器', {}],
    ['removeWrapper', { removeWrapper: true }]
  ])('%s: 调用方不写不透明度时 img 直接可见', (_, props) => {
    const tokens = tokensOf(render(props))

    expect(tokens).toContain('opacity-100')
    expect(tokens).not.toContain('opacity-0')
  })

  it.each([
    ['带外层容器', {}],
    ['removeWrapper', { removeWrapper: true }]
  ])('%s: 调用方写的不透明度生效, 不被默认值盖掉', (_, props) => {
    const tokens = tokensOf(
      render({ ...props, className: 'size-full object-cover opacity-90' })
    )

    expect(tokens).toContain('opacity-90')
    expect(tokens).not.toContain('opacity-100')
    expect(tokens).not.toContain('opacity-0')
    expect(tokens).toContain('size-full')
    expect(tokens).toContain('object-cover')
  })

  it('外层容器只在没有 removeWrapper 时渲染, 默认的不透明度不落在它上面', () => {
    const wrapped = render()
    const bare = render({ removeWrapper: true })

    expect(wrapped).toMatch(/<div class="[^"]*"[^>]*> ?<img\b/)
    expect(wrapped.match(/<div class="([^"]*)"/)![1]).not.toContain('opacity')
    expect(bare).not.toContain('<div')
  })

  it('img 上没有 loading 属性, 其余属性原样落到 img', () => {
    const img = imgOf(
      render({
        removeWrapper: true,
        width: 128,
        style: { aspectRatio: '16/9' }
      })
    )

    expect(img).not.toMatch(/\sloading=/)
    expect(img).toContain(`src="${src}"`)
    expect(img).toContain('alt="kun"')
    expect(img).toContain('width="128"')
    expect(img).toContain('aspect-ratio:16/9')
  })
})

// 只编译、不执行: loading 不在属性里, 传了过不了 tsc
export const kunImageRejectsLoading: KunImageProps = {
  alt: 'kun',
  src,
  // @ts-expect-error 探测图带 lazy 时不发请求, 要懒加载的图用原生 img
  loading: 'lazy'
}
