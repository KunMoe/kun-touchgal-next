---
paths:
  - 'utils/game/purchaseLink.ts'
  - 'utils/game/__tests__/purchaseLink.test.ts'
  - 'components/game/header/*.tsx'
  - 'components/game/header/button/*.tsx'
  - 'components/ui/Dropdown.tsx'
  - 'components/ui/overlay/__tests__/racContract.test.ts'
  - 'app/api/admin/setting/dlsite/**'
  - 'components/admin/setting/DlsiteSetting.tsx'
  - 'validations/edit.ts'
  - 'migration/purchaseSection/**'
---

# 正版购买入口（页头「购买」菜单）

外链的去向与站点配置见 `site-config.md`；下拉原语见 `ui-primitives.md`；懒加载的通用做法见 `ui-lazy.md`。

## 链接从哪来

- 购买入口是结构化数据，不写在简介里：从条目的 `dlsite_code`、`steam_id`、`official_link` 三列与后台的 DLsite 推广设置拼出。
- 拼接与排序只在纯模块 `utils/game/purchaseLink.ts` 的 `buildGamePurchaseLinks`：领取优惠券 > DLsite > Steam > 官方链接。
  - 优惠券只跟着 DLsite 项出现，条目没有 DLsite 编号或后台没填优惠券链接都不出。
  - 没配置推广 ID 时，DLsite 项退回普通商品页。
  - 三列都没有时返回空数组，按钮不渲染。
- 别处不手拼 DLsite 的推广地址。「游戏信息」页签里那条不带推广 ID 的普通链接是存量，没有并过来。
- `official_link` 只收带主机的 http(s) 地址（`validations/edit.ts` 的 `officialLinkSchema`）。DLsite（RJ / VJ 编号）与 Steam 的链接不存进它，由另外两列得出。

## DLsite 推广设置

- 事实源是 `admin_setting` 的 `dlsite` 一行（`{ couponLink, affiliateId }`，空串即未配置），后台「网站设置」经 `PUT /api/admin/setting/dlsite` 改，带审计 `setting.dlsite`。
- 它走服务端 prop 通道：`app/[id]/page.tsx` 用 `getDlsiteConfigOrFactory` 读出（读不到按没配置算，不让一项推广设置拖垮详情页），在服务端算好 `purchaseLinks`，经 `GameHeaderContainer` → `GameHeaderInfo` → `GameHeaderActions` 下传，不交给 `GameHeaderClientEffects`。
- 后台设置页用原样抛错的 `getDlsiteConfig`：那里读到的值会被表单整份存回去。
- 不进 `GET /api/site/config` / `siteConfigStore`（那里只放外链策略），也不进 game 详情缓存：改设置没有失效路径，放进去要等缓存过期才生效。

## 菜单（`components/game/header/button/BuyButton.tsx`）

- 菜单项是带 `href` 的 `DropdownItem`，去向只由 `resolveKunLinkNavigation` 判定，组件自己不接点击。`target` / `rel` 怎样透传到 `<a>`、哪些地址走客户端路由，由 `components/ui/overlay/__tests__/racContract.test.ts` 钉住。
- 菜单部分（同目录的 `BuyMenu.tsx`，连同下拉一族）只经 `BuyButton.tsx` 的 `import()` 加载，不要改回静态导入：那会让 `/[id]` 的首屏 JS 多 24 KB gz。
- 悬停或聚焦时预取，第一次按下时挂载菜单、顶替占位按钮，由 `Dropdown` 的 `openOnMount` 代为打开（键盘按下传 `'first'`，其余传 `'menu'`）。分块取不到就 toast，并且不记住这次失败。
- 占位按钮在挂上菜单之前就写 `aria-haspopup` / `aria-expanded`，读屏前后听到的都是收起的菜单按钮。
- 不要给触发按钮包一层组件：浮层触发器按子元素的类型认 `KunButton`。
- `openOnMount` 是先聚焦触发器、再打开，顺序不要对调，否则菜单关闭后焦点落到 body（理由在 `components/ui/Dropdown.tsx`）。

## 存量简介里的「支持正版」段

- 简介末尾的 `## 支持正版` 加一行 `::kun-link` 是发布者沿用的惯例，仓库里没有生成它的模板。提交链路不拦这一段，之后又出现了就重跑一次性脚本 `pnpm exec esno migration/purchaseSection/migrate.ts [--apply]`（默认只预演，可重复运行）。
- 规则全在纯模块 `migration/purchaseSection/plan.ts`：
  - 认不出的段整条不动，进记录文件。
  - 链接是 DLsite 商品页或 Steam 商店页时与已存的编号对账：相同只删段，不同保留已存的，没存且编号空闲就回填，编号被别的条目占用的不保存。
  - 其余 http(s) 地址进 `official_link`。
- 参数、记录文件与逐条备份的位置在 `migrate.ts` 的文件头。
- 脚本归档出仓库时，连同 `server/db/locks.ts` 规则 M 里登记它的那一句一起删。
