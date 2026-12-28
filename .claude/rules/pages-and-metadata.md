---
paths:
  - 'app/**/page.tsx'
  - 'app/**/layout.tsx'
  - 'app/**/actions.ts'
  - 'app/**/metadata.ts'
  - 'app/**/{loading,error,not-found,global-error}.tsx'
  - 'app/{providers,robots,sitemap}.{ts,tsx}'
  - 'app/__tests__/**'
  - 'config/routePolicy.ts'
  - 'config/__tests__/routePolicy.test.ts'
  - 'server/sitemap/**'
  - 'utils/actions/**'
  - 'utils/pageMetadata.ts'
  - 'utils/structuredData.ts'
  - 'utils/kunParkFocus.ts'
  - 'components/kun/{SkipLink,JsonLd}.tsx'
---

# 页面、404、metadata 与抓取

一个地址对搜索引擎的公开契约（能否抓取、能否索引、规范地址、标题、是否进站点地图）各有唯一出处，下面逐项写明。帮助文档的内容见 `posts.md`；会话水合见 `client-session.md`。

## 服务端组件与页面读取器

- 默认保留 Server Component，只有 hooks、浏览器 API、Zustand 或交互式组件才加 `'use client'`。`app/layout.tsx` 与 `app/providers.tsx` 是根布局、会话水合与客户端 provider 栈。
- `actions.ts` 与 `utils/actions/` 是只在服务端被 await 的页面读取器：首行写 `import 'server-only'`，不写 `'use server'`（`kun/inv-server-01`）。那个指令不是「仅服务端」标记，它把每个导出登记成可被直接 POST 的 Server Function。
- 确实需要客户端调用的 Server Function 时，把文件加进那条规则的 `ignores`，并在函数内自行校验入参与鉴权。
- 不要用没有 fallback 的 `<Suspense>` 包住整页：站内跳转时 React 先提交空内容，Next 找不到滚动目标，新页面停在上一页的滚动位置；脚本块失败一次，正文就一直空白。`/settings/user` 因为 `useSearchParams` 要过 `next build`，保留。

## 不存在与 404

- 实体页的「不存在」用类型表达：共享 service（`getGamePageData`、`getGameResourceDetail`、`getCompanyById`）返回 `null`，不返回中文串。service 与 Route Handler 里不调 `notFound()`（在 Route Handler 里它变成 HTTP 404，改了接口的线上行为）；文案只在路由边界产生，例如 `GET /api/company` 把 `null` 翻成「未找到公司」。
- 页面读取器在 service 返回 `null` 或路由段参数不合法时调 `notFound()`，由 `app/not-found.tsx` 渲染，返回类型里不再含「不存在」。其余失败仍以字符串返回，页面渲染 `ErrorComponent`。
- `/[id]`、`/[id]/resource/[resourceId]`、`/company/[id]` 上方不要加 `loading.tsx` 或 Suspense：开始流式输出后状态码已定，404 会退化成 200 加 noindex。
- 「存在但不展示」（NSFW 屏蔽）不是不存在，仍走页面自己的分支。

## 地标与标题

- 全站只有一个 `main`，由 `app/layout.tsx` 给（`id="kun-main"`，顶栏、面包屑与页脚在它外面），页面与嵌套布局不再写 `<main>`；顶替根布局的 `app/global-error.tsx` 自带一个（`app/__tests__/main-landmark.test.ts` 执法）。每个页面的标题写成 `h1`。
- 「跳到正文」（`components/kun/SkipLink.tsx`）自己移焦点，不要改回纯锚点跳转；也不要给 `main` 长期挂 `tabIndex={-1}`。要把焦点停到不可聚焦的容器上用 `utils/kunParkFocus.ts`。理由在这两个文件的注释里。

## 写页面的 metadata

- 不带 `generateMetadata` 的页面在 `metadata.ts`（一般在同目录）写 `export const kunMetadata = kunPageMetadata({ title, description?, keywords?, noindex?, canonicalPath?, social? })`（`utils/pageMetadata.ts`），页面原样转出 `export const metadata: Metadata = kunMetadata`。整页清空的 `/tag` 用 `generateNullMetadata`。
- 带 `generateMetadata` 的详情页，模板函数同样经这个工厂；卡片与页面不同的部分（社交标题、图片、`og:type` 为 article 及其时间、twitter 卡片版式）走 `social`。
- `title` 只写页面名：站点后缀只由根布局的 `title.template` 补，客户端改 `document.title` 用 `kunDocumentTitle`。中间的 layout 不声明 `title`：字符串标题会把模板清掉，它下面的页面就没有后缀。
- 不手写 canonical、`og:url` 与 `openGraph` / `twitter`。规范地址由根布局与工厂给的 `'./'` 按当前 pathname 解析，没写 metadata 的新页面也是它自己；Next 对 `openGraph` / `twitter` 是整块替换，自己写一块就丢掉站点名、语言与地址。
- `canonicalPath` 只在规范地址不是请求地址本身时写：`/apply/success` 与 `/apply/pending` 归到 `/apply`（已裁定的例外），以及详情页按实体自己的标识给出（`/company/8.5` 要回到 `/company/8`）。
- 可索引的页面不输出 `robots` 字段：测试站点靠根布局的 noindex 被页面继承。

## 登记抓取策略

- 每个 `page.tsx` 在 `config/routePolicy.ts` 的 `KUN_ROUTE_POLICY` 登记一种：`listed`（进站点地图）、`unlisted`（可索引、不提交）、`noindex`（页面要同时写 `noindex: true`）、`blocked`（robots.txt 禁抓）。`app/robots.ts` 与站点地图的静态部分都从它派生。
- 带参数的 `listed` 路由在 `server/sitemap/entries.ts` 各有一个展开函数，缺了或多了都过不了类型检查。
- 登录闸门不归这张表，仍是 `proxy.ts` 的 matcher。

## 站点地图

- `app/sitemap.ts` 是运行期路由（`force-dynamic`），构建不查库。`server/sitemap/load.ts` 每个进程记一小时；加载失败或 30 秒没返回都不记，回 500。
- 作品按游客视角（`toGameWhere(PUBLIC_VISIBILITY)`）过滤；会社只收名下至少有一部这样的作品的，其余会社页对游客是空列表，可能被当成 soft 404。origin 只取 `kunMoyuMoe.domain.main`。
- `public/` 下不放 `robots.txt` 与 `sitemap.xml`：同名文件先于路由被返回，prebuild 见到就拒绝构建（见 `deploy.md`）。

## 结构化数据

- 由 `utils/structuredData.ts` 生成、经 `components/kun/JsonLd.tsx` 的 `KunJsonLd` 写进页面，只影响搜索结果的外观。首页是 WebSite；作品、会社、文档页是 BreadcrumbList，层级与名称取可见面包屑的 `createBreadcrumbItem`，传入的与交给 `KunBreadcrumbTitle` 的是同一对地址与标题。
- 对访客屏蔽的作品标题为空、不足两级，不输出：作品名不得出现在源码里。
- `<` 一律转义成 `\u003c`，不要去掉：作品名来自用户输入，`</script>` 会关掉标签。

## 护栏

- `app/__tests__/page-metadata.test.ts` 把每个页面真实的段链交给 Next 自己的解析函数重放（正式站点与测试站点各一遍），核对站点后缀恰好一次、规范地址与 `og:url` 指向自己、索引声明与进不进站点地图都与登记一致、测试站点全部 noindex。`config/__tests__/routePolicy.test.ts` 核对登记表与 `page.tsx` 一一对应。
- 新增带 `generateMetadata` 的 page / layout，要在前一份测试的 `DYNAMIC_LAYERS` 里登记一份夹具；读数据那一步不在护栏里。
- 段链是测试照着 Next 的 `collectMetadata` 自己拼的：升级 Next 后要人工对一遍，并核对 `'./'` 是否仍按 pathname 解析（细节在这份测试的注释里）。
