import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KunImage } from '../Image'
import { v2Slots } from '../v2/engine'
import { v2Image } from '../v2/image.gen'
import type { KunImageProps } from '../Image'

// 内容图 SSR 即可见、不带 loading 这两条规则由 KunImage 一处给出 (理由在 Image.tsx 的注释)。
// 这里断言的是冻结的 v2 image 表 (v2/image.gen.ts) 与 cn 合并之后落在 <img> 上的结果: 改了表、
// 合并配置或实现之后变红, 先判断 img 槽位是否还以 opacity-0 起步, 不要放宽断言。逐个调用点的集成
// 用例在 components/__tests__/ssr-image-visible.test.ts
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

  it('服务端标记里没有 data-loaded (水合之后由探测图推进), 外层容器不画骨架', () => {
    for (const radius of ['none', 'lg'] as const) {
      const html = render({ radius })
      const slots = v2Slots(v2Image, {
        radius,
        showSkeleton: false,
        disableAnimation: false
      })

      expect(html).not.toContain('data-loaded')
      expect(html.match(/<div class="([^"]*)"/)![1]).toBe(slots.wrapper)
    }
  })

  it('外层容器的最大宽度照 v2 取 width, 没写 width 时是 fit-content', () => {
    // React 19 为服务端渲染的 <img> 补的 preload 链接排在最前面, 只看外层容器的开标签
    const wrapperOf = (html: string) => /<div [^>]*>/.exec(html)![0]

    expect(wrapperOf(render({ width: 128 }))).toContain(
      'style="max-width:128px"'
    )
    expect(wrapperOf(render({ width: '100%' }))).toContain(
      'style="max-width:100%"'
    )
    expect(wrapperOf(render())).toContain('style="max-width:fit-content"')
  })

  it('height 有值时照 v2 另写一份行内高度, 调用方的 style 排在后面', () => {
    expect(imgOf(render({ height: '100%', removeWrapper: true }))).toContain(
      'height="100%" style="height:100%"'
    )
    expect(
      imgOf(render({ height: 64, style: { aspectRatio: '1' } }))
    ).toContain('style="height:64px;aspect-ratio:1"')
    expect(imgOf(render())).not.toContain('style=')
  })

  // 类型拦不住的调用还有运行时这一道: 展开带进来的 loading 到不了 img (也就到不了探测图),
  // fallbackSrc 不生效 (没有背景图, 也不因为它关掉骨架)
  it('绕过类型传进来的 loading / fallbackSrc 不生效', () => {
    const leaked = { loading: 'lazy', fallbackSrc: '/touchgal.avif' }
    const html = render({ ...(leaked as object) })

    expect(imgOf(html)).not.toMatch(/\sloading=/)
    expect(html).not.toContain('background-image')
    expect(html).not.toContain('touchgal.avif')
  })
})

// 只编译、不执行: loading / fallbackSrc 不在属性里, 直接写与展开进来都过不了 tsc
export const kunImageRejectsLoading: KunImageProps = {
  alt: 'kun',
  src,
  // @ts-expect-error 探测图带 lazy 时不发请求, 要懒加载的图用原生 img
  loading: 'lazy'
}
const lazyProps = { alt: 'kun', src, loading: 'lazy' as const }
export const kunImageRejectsSpread = () => [
  // @ts-expect-error 展开带进来的 loading
  createElement(KunImage, { ...lazyProps }),
  // @ts-expect-error 回落图与默认可见相冲突
  createElement(KunImage, { alt: 'kun', src, fallbackSrc: '/touchgal.avif' })
]
