// 对外公开的两个 GET 接口的旧地址。条目从 patch 改名为 game 时接口搬到了 /api/game/*, 站内调用都
// 走新地址; 这两个有站外的调用方 (app/api/__tests__/routeManifest.test.ts 的公开理由), 旧地址照旧
// 可用。其余 /api/patch/* 没有站外契约, 不保留
export const kunApiRewrites = [
  {
    source: '/api/patch/introduction',
    destination: '/api/game/introduction'
  },
  { source: '/api/patch/moyu', destination: '/api/game/moyu' }
]
