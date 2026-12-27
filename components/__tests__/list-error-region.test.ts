import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KunListError, KunListRegion } from '~/components/kun/ListError'

// KunListError 的「重试」按下后宿主换成加载中, 失败块连同聚焦着的按钮一起卸载。焦点靠外层的
// KunListRegion 接住 (卸载时停到它上面, 再次失败时接回按钮); 宿主漏包这一层时什么都不报,
// 焦点只是悄悄掉回 body。没有 DOM 测试层看不到焦点, 这里钉住的是结构: 用了失败块就得包在列表区里
const root = fileURLToPath(new URL('../..', import.meta.url))

const collect = (dir: string): string[] =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : collect(path)
    }
    return entry.name.endsWith('.tsx') ? [path] : []
  })

const hosts = ['components', 'app']
  .flatMap(collect)
  .filter((file) => file !== join('components', 'kun', 'ListError.tsx'))
  .map((file) => ({ file, source: readFileSync(join(root, file), 'utf-8') }))
  .filter(({ source }) => source.includes('<KunListError'))

describe('KunListError 的宿主把它放在 KunListRegion 里', () => {
  it('找得到宿主 (扫描没有落空)', () => {
    expect(hosts.length).toBeGreaterThanOrEqual(10)
  })

  it.each(hosts)('$file', ({ source }) => {
    const errors = [...source.matchAll(/<KunListError\b/g)]
    for (const match of errors) {
      const before = source.slice(0, match.index)
      const opened = before.lastIndexOf('<KunListRegion')
      const closed = before.lastIndexOf('</KunListRegion>')
      expect(opened, '失败块之前没有打开的 KunListRegion').toBeGreaterThan(
        closed
      )
      expect(source.indexOf('</KunListRegion>', match.index)).toBeGreaterThan(
        match.index
      )
    }
  })
})

// 公开列表读取失败时曾经清空列表与总数: 画成「暂无」、收起分页器, 没有重试 (CLIENT-1)。
// 失败要占住列表的位置, 总数留着, 分页器才停在没读到的那一页上
describe('公开列表读取失败不画成空态', () => {
  it.each([
    'components/game/resource/Resource.tsx',
    'components/game/comment/Comments.tsx',
    'components/resource/Container.tsx',
    'components/galgame/Container.tsx',
    'components/search/Container.tsx',
    'components/tag/detail/Container.tsx',
    'components/company/detail/Container.tsx',
    'components/user/comment/Container.tsx',
    'components/user/rating/Container.tsx',
    'components/user/resource/Container.tsx'
  ])('%s', (file) => {
    const source = readFileSync(join(root, file), 'utf-8')
    expect(source).toContain('<KunListError')

    // 取数函数: 从切到加载中起, 到它后面的第一个 effect 为止
    const start = source.indexOf('    setLoading(true)\n')
    const body = source.slice(
      start,
      source.indexOf('  useEffect(() => {', start)
    )
    expect(start).toBeGreaterThan(-1)
    expect(body).toMatch(/\bset(?:Error|Failure)\((?!null\))/)
    expect(body).not.toMatch(/\bsetTotal(?:Count)?\(0\)/)
  })
})

describe('KunListError 的结构', () => {
  const render = (inRegion: boolean) => {
    const error = createElement(KunListError, {
      message: '会话服务暂时不可用 (HTTP 503)',
      onRetry: () => {}
    })
    if (!inRegion) {
      return renderToString(error)
    }
    // createElement 的类型要求必填的 children 写在 props 里 (这是 .ts 文件, 写不了 JSX)
    // eslint-disable-next-line react/no-children-prop
    const region = createElement(KunListRegion, {
      className: 'space-y-4',
      children: error
    })
    return renderToString(region)
  }

  it('「重试」经 aria-describedby 关联失败原因', () => {
    const html = render(true)
    const messageId = /<p id="([^"]+)" class="text-danger">/.exec(html)?.[1]
    expect(messageId).toBeTruthy()
    expect(html).toContain('会话服务暂时不可用 (HTTP 503)')
    expect(html).toMatch(
      new RegExp(`<button[^>]*aria-describedby="${messageId}"[^>]*>`)
    )
  })

  it('列表区是失败块的父元素, 平时不带 tabindex', () => {
    const html = render(true)
    expect(html).toMatch(/^<div class="space-y-4"><div class="space-y-3 /)
  })

  it('不在列表区里渲染不抛错', () => {
    expect(render(false)).toContain('重试')
  })
})
