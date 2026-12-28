---
paths:
  - 'store/siteConfigStore.ts'
  - 'config/redirect.{ts,json}'
  - 'types/api/site.ts'
  - 'app/redirect/**'
  - 'components/redirect/**'
  - 'app/api/site/**'
  - 'app/api/admin/setting/**'
  - 'app/admin/setting/**'
  - 'components/admin/setting/**'
  - 'components/kun/external-link/**'
  - 'components/kun/rich-text/**'
  - 'utils/kunLinkNavigation.ts'
---

# 站点级配置与外链跳转设置

站点级配置指同一时刻对所有访客都一样的值。它不经会话下发，不进 `UserState` / userStore：会话只带访客自己的数据，而游客没有会话，借会话下发的配置对游客永远不生效。

链接去向的判定见 `rich-text.md`；DLsite 推广设置走的是另一条服务端 prop 通道，见 `purchase-links.md`。

## 事实源与出厂默认

- 外链跳转设置的事实源是 `admin_setting` 的 `redirect` 一行，读链是 Redis（纯缓存）→ 库 → 出厂默认。
- 出厂默认全仓只有 `config/redirect.json` 一份，经 `config/redirect.ts` 的 `kunFactoryRedirectConfig` 带类型导入（键名对不上时编译不过），编译进包里，运行期不读盘。
- 面向访客的读取（跳转页、公开接口）用 `getRedirectConfigOrFactory`：Redis 或库抛错时按出厂默认应答，并记 `site.redirect_config_fallback`。跳转页在下载的必经之路上，不能因为读不到配置而打不开。后台的读取仍用 `getRedirectConfig`，读不到就该报错。
- 后台保存只做「写库 + 刷 Redis」，不失效会话缓存。

## 两条通道，每个字段只走一条

倒计时秒数走服务端 prop：

- `app/redirect/page.tsx`（`force-dynamic`）读出，作为 `delaySeconds` 一路传到 `CountdownTimer`。倒计时只在挂载那一刻采样一次，值必须在那之前就定下来，所以不从客户端的 store 读，`KunPublicSiteConfig` 里刻意没有这一项。
- 为 0 时不挂倒计时、按钮直接可用。进度条的百分比只由 `components/redirect/countdown.ts` 的 `getKunCountdownProgress` 算。

链接策略（开关与排除域名）走公开接口：

- `GET /api/site/config`（`auth: 'public'`，不读会话，只回这两项）进 `store/siteConfigStore.ts`。它不持久化，每个文档取到一次之后不再取。
- 取到之前、取不到与应答形状不对时用出厂默认：跳转页开着，只有出厂列表里的两个本站系域名直达。后台若把这两个域名从排除列表里删了，它们在这段时间里仍然直达。
- 渲染期用 `useKunExternalLinkPolicy()`（`KunExternalLink`）；事件里读当前值用 `getKunExternalLinkPolicy()`（`KunRichText`，它在挂载时调 `ensureKunSiteConfig()`）。
- 只有渲染外链的组件触发这次请求，不在根布局挂 loader：没有外链的页面不多一个请求。也不要把它做成通用的配置注册表。

## 公开接口的缓存头

- `Cache-Control` 取 `config/cache.ts` 的 `KUN_PUBLIC_SITE_CONFIG_CACHE_CONTROL`（`public, max-age=60`）。不能带 `no-store`（会让整页进不了 bfcache），不加 `stale-while-revalidate`，理由写在那个常量旁边。
- 后台改了设置，倒计时秒数立即生效；链接策略要等访客在最迟一分钟之后的下一次整页加载才取到新值，已经开着的文档不会自己更新。管理员自己核对时也一样，后台设置页的提示文案写了这一点。
- 发布后在生产浏览器里核对这个接口的应答头（`decision-making/7.edge-security-contract.md` 第三部分第 6 项）。

## 浏览器冒烟

没有 DOM 测试层，改跳转页的组件或两个链接消费点之后逐项过一遍：

- 游客与登录用户，分别点简介、评论、下载卡片里的排除域名与非排除域名链接。
- 后台改延时之后整页打开 `/redirect`；延时为 0 再开一次。
- 游客点简介里的外链，走「作品页 → 跳转页 → 外站 → 后退 → 后退」，两次后退都从 bfcache 恢复。
