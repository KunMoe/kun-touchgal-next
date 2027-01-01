import type { GameScreenshot } from './game'

// /edit/rewrite/[uniqueId] 的表单基线: 页面直接读库得到, 不经详情页的 Redis 读缓存
export interface GalgameRewriteInitial {
  id: number
  uniqueId: string
  // 现在的封面地址 (game.banner)。重写页的封面区拿它展示; 换封面在提交时另发给 /api/game/banner,
  // 不在 PUT /api/edit 的请求体里, 也不进指纹
  banner: string
  name: string
  introduction: string
  released: string
  contentLimit: string
  // 按 game_alias.id 升序, 即上次保存时的顺序
  alias: string[]
  externalIds: {
    vndbId: string
    vndbRelationId: string
    bangumiId: string
    steamId: string
    dlsiteCode: string
  }
  // 没有官方购买链接时是空串 (库里是 NULL)
  officialLink: string
  // 没有 PV 视频链接时是空串 (库里是 NULL)
  pvLink: string
  // 现存标签带 id: 表单按 id 提交要移除的, 不再把名字列表当作全集回传
  tags: { id: number; name: string }[]
  // 现有的游戏截图, 按 id 升序 (上传的先后)。重写页的截图区拿它展示; 增删在提交时另发给
  // /api/game/screenshot, 不在 PUT /api/edit 的请求体里, 也不进指纹
  screenshots: GameScreenshot[]
  // 读到基线时这些字段的指纹, 提交时原样带回, 服务端据此发现期间别人的修改
  baseFingerprint: string
}
