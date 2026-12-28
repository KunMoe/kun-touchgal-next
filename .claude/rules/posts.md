---
paths:
  - 'posts/**'
  - 'lib/mdx/**'
  - 'app/doc/**'
  - 'components/home/carousel/mdx.ts'
  - 'scripts/release/verify.ts'
---

# 帮助文档与公告（`posts/**/*.mdx`，经 `/doc` 渲染）

页面的 metadata 见 `pages-and-metadata.md`。

## 写文章

- frontmatter 由 `lib/mdx/postIndex.ts` 的 `kunPostFrontmatterSchema`（strict）校验：键名写错、缺字段、YAML 写坏都让构建失败，报错带文件路径。`description` 与 `pin` 可以不写，留空等于没写。
- `date` 只收日历日（`2026-05-11` 或 `2025-2-6`），不带时刻。已知限制：补零却不存在的日子（`2025-02-30`）会被 YAML 进位成 3 月 2 日，拦不住。
- 排序是日期新的在前，同一天按 slug 升序。slug 是相对 `posts/` 的路径去掉扩展名，也是文章的身份与 `/doc/<slug>` 的地址，改文件名就是换地址。
- 头图（`banner`）用 AVIF，宽不超过 1280、体积不超过 150 KB（1280 宽、quality 50 一般在 60–110 KB）。最新一篇置顶公告的头图是首页首屏最大的元素，浏览器直接下载原图（`/_next/image` 关着），体积直接决定首页的 LCP（331 KB 换成 105 KB，1.6 Mbps 下从 4.0 秒降到 2.5 秒）。
- 换图要上传成新文件名再改 `banner` 的地址，不要覆盖原地址：图床的缓存约 83 天，访客与 CDN 会一直用旧图。存量里 1920 宽但不超过 150 KB 的不必重做。

## 只有一份索引（`lib/mdx/postIndex.ts`）

- 遍历目录、校验 frontmatter、定 slug / 链接 / 日期 / 排序都只在这里。列表与上一篇 / 下一篇（`lib/mdx/getPosts.ts`）、侧栏树（`lib/mdx/directoryTree.ts` 的 `buildKunDocTree`）、首页置顶轮播（`components/home/carousel/mdx.ts` 的 `toKunCarouselPosts`）、站点地图都从 `loadKunPostIndex()` 派生。
- 别处不 `readdirSync` 遍历 `posts/`，不导入 gray-matter（`kun/inv-post-01`）。新的派生视图在索引上写一个纯函数。
- 加 frontmatter 字段先改 schema，页面拿到的类型是由它推导的 `KunPostFrontmatter`。
- 日期归一成那一天 UTC 0 点的 ISO 串，与构建机的时区无关；不落在 UTC 0 点的时刻不收。
- 调 gray-matter 时带着的空 options 不要去掉：不带时它按源文本缓存，写坏的 YAML 第二次读会报成「缺 title」。
- 索引在 dev 之外每个进程只读一次，dev 下每次重读，改了 `.mdx` 不必重启。正文不进索引，`readKunPostContent` 只收索引里的条目。
- 正文渲染只走 `lib/mdx/CustomMDX.tsx` 的 next-mdx-remote，不要加回 `@next/mdx`。

## 文章怎样进发布

- 根固定为 `process.cwd()` 下的 `posts`，写成常量。不要改成参数，不做多根探测，不标 `turbopackIgnore`：Turbopack 的文件追踪靠这个写法认出只读这个目录。`next.config.ts` 的 `outputFileTracingIncludes` 另有一条显式的 glob，两样都留着。
- postbuild 不复制 `posts/`。`/doc` 的预渲染读检出，首页轮播与站点地图在运行期读发布，所以 `scripts/release/verify.ts` 逐篇核对发布里的 `.mdx` 与检出相同，少一篇或多一篇都让构建失败。
- 它数文章的列法是照着索引另写的一份（这个文件只用 Node 自带的模块），改列法时两处一起改，一致由 `scripts/release/__tests__/verify.test.ts` 核对。
- 发布里缺了 `posts/` 时首页与 `/sitemap.xml` 回 500，金丝雀两个都探。
