import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getKunPosts, toKunCarouselPosts } from '~/components/home/carousel/mdx'
import { buildKunDocTree, getDirectoryTree } from '~/lib/mdx/directoryTree'
import {
  getAdjacentPosts,
  getAllPosts,
  getPostBySlug
} from '~/lib/mdx/getPosts'
import { buildKunPostIndex, loadKunPostIndex } from '~/lib/mdx/postIndex'
import { markdownToText } from '~/utils/markdownToText'
import type { KunTreeNode } from '~/lib/mdx/types'

// 临时目录放在仓库的 node_modules/.cache 下 (git、eslint、vitest、tsc 都不看它), 不写系统临时目录
const TEMP_BASE = path.join(
  process.cwd(),
  'node_modules/.cache/kun-post-index-tests'
)

// 一篇文章的源码。fields 里值为 null 的键不写出, 其余原样拼成一行 YAML
const post = (relative: string, fields: Record<string, string | null> = {}) => {
  const frontmatter = Object.entries({
    title: 'kun',
    banner: 'https://img.example/kun.avif',
    description: '描述',
    date: '2026-05-11',
    authorUid: '1',
    authorName: 'kun',
    authorAvatar: 'https://img.example/avatar.avif',
    authorHomepage: 'https://example.com',
    pin: 'false',
    ...fields
  })
    .filter(([, value]) => value !== null)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n')

  return { relative, source: `---\n${frontmatter}\n---\n\n正文\n` }
}

const slugsOf = (posts: readonly { slug: string }[]) =>
  posts.map((entry) => entry.slug)

const dateOf = (fields: Record<string, string | null>) =>
  buildKunPostIndex([post('a.mdx', fields)])[0].frontmatter.date

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('buildKunPostIndex: slug、目录与链接', () => {
  it('slug 是相对 posts/ 的路径去掉扩展名, 链接与目录都从它得出', () => {
    const index = buildKunPostIndex([
      post('root.mdx'),
      post('notice/common.mdx'),
      post('a/b/deep.mdx')
    ])

    expect(
      index.map(({ slug, directory, href }) => ({ slug, directory, href }))
    ).toEqual([
      { slug: 'a/b/deep', directory: 'a/b', href: '/doc/a/b/deep' },
      {
        slug: 'notice/common',
        directory: 'notice',
        href: '/doc/notice/common'
      },
      { slug: 'root', directory: '', href: '/doc/root' }
    ])
  })
})

describe('buildKunPostIndex: 日期', () => {
  it('YAML 日期与不补零的字符串日期都归一成那一天 UTC 0 点的 ISO 串', () => {
    expect(dateOf({ date: '2026-05-11' })).toBe('2026-05-11T00:00:00.000Z')
    expect(dateOf({ date: '2025-2-6' })).toBe('2025-02-06T00:00:00.000Z')
    expect(dateOf({ date: "'2026-05-11'" })).toBe('2026-05-11T00:00:00.000Z')
  })

  it('不随进程的时区变', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles')
    // 时区确实换了: 本地 0 点不再是 UTC 0 点
    expect(new Date(2025, 1, 6).toISOString()).toBe('2025-02-06T08:00:00.000Z')

    expect(dateOf({ date: '2025-2-6' })).toBe('2025-02-06T00:00:00.000Z')
    expect(dateOf({ date: '2026-05-11' })).toBe('2026-05-11T00:00:00.000Z')
  })

  it('恰好落在 UTC 0 点的时刻就是那一天', () => {
    expect(dateOf({ date: '2026-05-11 00:00:00' })).toBe(
      '2026-05-11T00:00:00.000Z'
    )
    expect(dateOf({ date: '2026-05-11T08:00:00+08:00' })).toBe(
      '2026-05-11T00:00:00.000Z'
    )
  })

  // 已知限制: 补零的写法由 YAML 先解析成 Date, 不存在的日子在那里就被进位了, 到 schema 时认不出来。
  // 这一条变红说明 YAML 解析器不再进位: 回来把限制的说明 (postIndex.ts、.claude/rules/posts.md) 一起改掉
  it('补零却不存在的日子被 YAML 进位成另一天, 拦不住', () => {
    expect(dateOf({ date: '2025-02-30' })).toBe('2025-03-02T00:00:00.000Z')
  })

  it.each([
    ['没写', null],
    ['留空', ''],
    ['不存在的日历日', '2025-2-30'],
    ['不存在的月份', '2025-13-1'],
    ['年份不足四位数的值', '0050-1-1'],
    ['带时刻', '2026-05-11 08:00:00'],
    ['带时区的时刻', '2026-05-11T02:00:00+08:00'],
    ['别的分隔符', '2025/2/6'],
    ['数字', '20260511']
  ])('date %s: 抛错, 带文件路径与字段名', (_, date) => {
    expect(() =>
      buildKunPostIndex([post('ok.mdx'), post('notice/bad.mdx', { date })])
    ).toThrow(/posts\/notice\/bad\.mdx 的 frontmatter 不合规[\s\S]*at date/)
  })
})

describe('buildKunPostIndex: frontmatter 校验', () => {
  it.each([
    ['不写', { description: null, pin: null }],
    ['留空', { description: '', pin: '' }],
    ['写成 ~', { description: '~', pin: '~' }]
  ])('description 与 pin %s: 取默认值', (_, fields) => {
    const [entry] = buildKunPostIndex([post('a.mdx', fields)])

    expect(entry.frontmatter.description).toBe('')
    expect(entry.frontmatter.pin).toBe(false)
  })

  it.each([
    ['缺 title', { title: null }, /at title/],
    ['title 为空', { title: "''" }, /at title/],
    ['缺 banner', { banner: null }, /at banner/],
    ['authorUid 不是整数', { authorUid: '1.5' }, /at authorUid/],
    ['pin 不是布尔', { pin: "'yes'" }, /at pin/],
    ['键名写错', { pinned: 'true' }, /"pinned"/]
  ])('%s: 抛错, 带文件路径', (_, fields, detail) => {
    const build = () => buildKunPostIndex([post('post/bad.mdx', fields)])

    expect(build).toThrow('posts/post/bad.mdx 的 frontmatter 不合规')
    expect(build).toThrow(detail)
  })

  it('frontmatter 不是合法的 YAML: 抛错, 带文件路径', () => {
    expect(() =>
      buildKunPostIndex([
        { relative: 'post/bad.mdx', source: '---\ntitle: [未闭合\n---\n正文\n' }
      ])
    ).toThrow('posts/post/bad.mdx 的 frontmatter 解析失败')
  })

  // gray-matter 不带 options 调用时按源文本缓存, 而且在解析之前就写进去: 第二次会拿到 data 为空的对象,
  // 报成「缺 title」。dev 下每个请求都重读, 刷新之后看到的必须还是真正的原因
  it('同一份写坏的 YAML 再读一次, 报的还是解析失败', () => {
    const files = [
      { relative: 'post/bad.mdx', source: '---\ntitle: "没有闭合\n---\n正文\n' }
    ]

    expect(() => buildKunPostIndex(files)).toThrow('frontmatter 解析失败')
    expect(() => buildKunPostIndex(files)).toThrow('frontmatter 解析失败')
  })

  it('textCount 沿用原来的估算: 整个文件 (含 frontmatter) 的近似字数减 300', () => {
    const file = post('a.mdx')
    const [entry] = buildKunPostIndex([file])

    expect(entry.textCount).toBe(markdownToText(file.source).length - 300)
    // 夹具确实带着 frontmatter: 只数正文的话对不上
    expect(markdownToText(file.source).length).toBeGreaterThan(
      markdownToText('\n正文\n').length
    )
  })
})

describe('buildKunPostIndex: 排序', () => {
  const files = [
    post('notice/b.mdx', { date: '2025-1-21' }),
    post('post/new.mdx', { date: '2026-05-11' }),
    post('notice/a.mdx', { date: '2025-01-21' }),
    post('notice/old.mdx', { date: '2024-12-31' }),
    post('post/a.mdx', { date: '2025-1-21' })
  ]
  const sorted = ['post/new', 'notice/a', 'notice/b', 'post/a', 'notice/old']

  it('日期新的在前, 同一天按 slug 升序', () => {
    expect(slugsOf(buildKunPostIndex(files))).toEqual(sorted)
  })

  it('结果与文件的枚举顺序无关', () => {
    expect(slugsOf(buildKunPostIndex(files.toReversed()))).toEqual(sorted)
  })
})

describe('buildKunDocTree', () => {
  it('按目录分组: 目录排在它最新那篇文章的位置上, 日期取最新一篇', () => {
    const tree = buildKunDocTree(
      buildKunPostIndex([
        post('notice/old.mdx', { title: '旧公告', date: '2025-1-21' }),
        post('post/sub/deep.mdx', { title: '深层', date: '2026-05-11' }),
        post('root.mdx', { title: '根下', date: '2026-01-01' }),
        post('post/mid.mdx', { title: '中间', date: '2025-06-01' })
      ])
    )

    expect(tree).toEqual({
      name: 'doc',
      label: undefined,
      date: '2026-05-11T00:00:00.000Z',
      path: '',
      type: 'directory',
      children: [
        {
          name: 'post',
          label: '普通文章',
          date: '2026-05-11T00:00:00.000Z',
          path: 'post',
          type: 'directory',
          children: [
            {
              name: 'sub',
              label: undefined,
              date: '2026-05-11T00:00:00.000Z',
              path: 'post/sub',
              type: 'directory',
              children: [
                {
                  name: 'deep',
                  label: '深层',
                  date: '2026-05-11T00:00:00.000Z',
                  path: 'post/sub/deep',
                  type: 'file'
                }
              ]
            },
            {
              name: 'mid',
              label: '中间',
              date: '2025-06-01T00:00:00.000Z',
              path: 'post/mid',
              type: 'file'
            }
          ]
        },
        {
          name: 'root',
          label: '根下',
          date: '2026-01-01T00:00:00.000Z',
          path: 'root',
          type: 'file'
        },
        {
          name: 'notice',
          label: '公告',
          date: '2025-01-21T00:00:00.000Z',
          path: 'notice',
          type: 'directory',
          children: [
            {
              name: 'old',
              label: '旧公告',
              date: '2025-01-21T00:00:00.000Z',
              path: 'notice/old',
              type: 'file'
            }
          ]
        }
      ]
    })
  })

  it('没有文章时是一个空的根', () => {
    expect(buildKunDocTree([])).toMatchObject({
      date: '',
      path: '',
      children: []
    })
  })
})

describe('toKunCarouselPosts', () => {
  it('只取置顶的文章, 先后与链接取自索引 (根目录与多级目录下的文章也指向真实的 /doc 路径)', () => {
    const posts = toKunCarouselPosts(
      buildKunPostIndex([
        post('notice/plain.mdx', { date: '2026-06-01' }),
        post('root.mdx', { pin: 'true', date: '2025-01-01' }),
        post('a/b/deep.mdx', { pin: 'true', date: '2026-05-11' }),
        post('notice/pinned.mdx', { pin: 'true', date: '2026-05-11' })
      ])
    )

    expect(
      posts.map(({ link, directory, date }) => ({ link, directory, date }))
    ).toEqual([
      {
        link: '/doc/a/b/deep',
        directory: 'b',
        date: '2026-05-11T00:00:00.000Z'
      },
      {
        link: '/doc/notice/pinned',
        directory: 'notice',
        date: '2026-05-11T00:00:00.000Z'
      },
      { link: '/doc/root', directory: '', date: '2025-01-01T00:00:00.000Z' }
    ])
    expect(posts.every((entry) => entry.pin)).toBe(true)
  })
})

// 下面对着仓库里真实的 posts/ 跑: 只断言结构上恒成立的性质, 不写死篇数 (加一篇公告不该让测试变红)
describe('posts/ 的索引', () => {
  const index = loadKunPostIndex()

  const filesOnDisk = readdirSync('posts', {
    recursive: true,
    encoding: 'utf8'
  }).filter((file) => file.endsWith('.mdx'))

  it('posts/ 下每个 .mdx 都在索引里, slug 不重复', () => {
    expect(index.length).toBeGreaterThan(0)
    expect(slugsOf(index).toSorted()).toEqual(
      filesOnDisk
        .map((file) => file.replace(/\\/g, '/').replace(/\.mdx$/, ''))
        .toSorted()
    )
  })

  it('日期都是 UTC 0 点的 ISO 串, 链接都是 /doc/<slug>', () => {
    for (const entry of index) {
      expect(entry.frontmatter.date).toMatch(
        /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/
      )
      expect(entry.href).toBe(`/doc/${entry.slug}`)
    }
  })

  it('按全序排好: 日期不升, 同一天 slug 严格升序', () => {
    for (let i = 1; i < index.length; i++) {
      const [before, after] = [index[i - 1], index[i]]
      const sameDay = before.frontmatter.date === after.frontmatter.date
      expect(
        sameDay
          ? before.slug < after.slug
          : before.frontmatter.date > after.frontmatter.date
      ).toBe(true)
    }
  })

  it('列表、上一篇 / 下一篇与索引同序', () => {
    const slugs = slugsOf(index)

    expect(slugsOf(getAllPosts())).toEqual(slugs)
    slugs.forEach((slug, i) => {
      const { prev, next } = getAdjacentPosts(slug)
      expect(prev?.slug ?? null).toBe(slugs[i - 1] ?? null)
      expect(next?.slug ?? null).toBe(slugs[i + 1] ?? null)
    })
  })

  it('侧栏树里每篇文章恰好出现一次', () => {
    const files: string[] = []
    const collect = (node: KunTreeNode) => {
      if (node.type === 'file') {
        files.push(node.path)
      }
      node.children?.forEach(collect)
    }
    collect(getDirectoryTree())

    expect(files.toSorted()).toEqual(slugsOf(index).toSorted())
  })

  it('正文不带 frontmatter, frontmatter 是索引里校验过的那一份', () => {
    const [entry] = index
    const blog = getPostBySlug(entry.slug)

    expect(blog.frontmatter).toBe(entry.frontmatter)
    expect(blog.content.length).toBeGreaterThan(0)
    expect(blog.content.startsWith('---')).toBe(false)
  })

  it('索引里没有的 slug 不读文件, 直接抛错', () => {
    expect(() => getPostBySlug('../package')).toThrow('没有这篇文章')
    expect(() => getPostBySlug(`${index[0].slug}.mdx`)).toThrow('没有这篇文章')
  })

  it('首页轮播取的就是索引里置顶的那几篇', () => {
    const pinned = index.filter((entry) => entry.frontmatter.pin)

    expect(getKunPosts()).toEqual(toKunCarouselPosts(index))
    expect(getKunPosts().map((entry) => entry.link)).toEqual(
      pinned.map((entry) => entry.href)
    )
  })
})

// 从磁盘读的那一层: 根是 cwd 下的 posts。换一个 cwd 重新求值模块, 让它读临时目录
describe('从磁盘读', () => {
  let dir: string

  const write = (relative: string, content: string) => {
    const file = path.join(dir, relative)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
  }

  const loadFresh = async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
    vi.resetModules()
    return await import('~/lib/mdx/postIndex')
  }

  beforeEach(() => {
    mkdirSync(TEMP_BASE, { recursive: true })
    dir = mkdtempSync(path.join(TEMP_BASE, 'posts-'))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  })

  it('递归到多级目录, 直接放在 posts/ 下的也算, 不是 .mdx 的不算', async () => {
    write('posts/root.mdx', post('root.mdx', { date: '2026-01-03' }).source)
    write(
      'posts/notice/common.mdx',
      post('notice/common.mdx', { date: '2026-01-02' }).source
    )
    write(
      'posts/a/b/deep.mdx',
      post('a/b/deep.mdx', { date: '2026-01-01' }).source
    )
    write('posts/notice/readme.md', '# 不是文章')
    write('posts/notice/img/pic.png', 'x')
    write('posts/.DS_Store', 'x')
    // posts/ 之外的不读
    write('other/outside.mdx', post('outside.mdx').source)

    const fresh = await loadFresh()
    const index = fresh.loadKunPostIndex()

    expect(slugsOf(index)).toEqual(['root', 'notice/common', 'a/b/deep'])
    expect(fresh.readKunPostContent(index[2])).toBe('\n正文\n')
  })

  it('posts/ 不存在: 抛错, 而且不记住 (目录回来之后下一次就读得到)', async () => {
    const fresh = await loadFresh()
    expect(() => fresh.loadKunPostIndex()).toThrow(/ENOENT/)

    write('posts/a.mdx', post('a.mdx').source)
    expect(slugsOf(fresh.loadKunPostIndex())).toEqual(['a'])
  })
})

describe('loadKunPostIndex 的记忆', () => {
  it('dev 之外每个进程只读一次', () => {
    expect(loadKunPostIndex()).toBe(loadKunPostIndex())
  })

  it('dev 下每次重读 (改了文章不必重启 dev)', () => {
    vi.stubEnv('NODE_ENV', 'development')

    const first = loadKunPostIndex()
    expect(loadKunPostIndex()).not.toBe(first)
    expect(loadKunPostIndex()).toEqual(first)
  })
})
