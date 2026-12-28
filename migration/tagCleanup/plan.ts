// 一次性标签清理 (PROD-6) 的规划器: 只算, 不碰库。命令行入口 (migrate.ts) 把全部标签交给它, 拿到
// 「哪些标签的作品关系要删、哪几个标签并成一个」再去执行

export interface TagRow {
  id: number
  name: string
  // 按关系行数出来的作品数, 不是 count 列
  games: number
  // 屏蔽了它的用户数, 只进清单给人过目
  blockers: number
}

export interface TagMerge {
  key: string
  keep: TagRow
  drop: TagRow[]
}

export interface TagCleanupPlan {
  // 名字在黑名单里、还挂着作品的: 删关系
  dirty: TagRow[]
  // 只差大小写或全半角的几条并成一条
  merges: TagMerge[]
  // 写法相近但不动的: KEEP_SEPARATE 里的, 以及与黑名单里的词只差写法的 (后者要清理就把这个写法
  // 也加进 lib/bgmDirtyTag.ts, 导入时的过滤也是逐字比的)
  separate: { key: string; tags: TagRow[] }[]
  nearDirty: TagRow[]
}

// 归组用的键: 全角半角统一 (NFKC), 再去首尾空白、转小写。只在这个脚本里用, 别名的规范形仍是
// utils/term/normalize.ts 的 aliasKey (不折叠全半角)
export const tagVariantKey = (name: string) =>
  name.normalize('NFKC').trim().toLowerCase()

// 归组键相同、含义却不同的, 不合并: Fog 与 Aquarium 是 VNDB 的「雾」与「水族馆」, FOG 与
// AQUARIUM 是 Bangumi 上的品牌名
export const KEEP_SEPARATE: ReadonlySet<string> = new Set(['fog', 'aquarium'])

const byGamesDesc = (a: TagRow, b: TagRow) => b.games - a.games || a.id - b.id

export const planTagCleanup = (
  tags: readonly TagRow[],
  dirtyNames: ReadonlySet<string>
): TagCleanupPlan => {
  const dirtyKeys = new Set([...dirtyNames].map(tagVariantKey))
  const plan: TagCleanupPlan = {
    dirty: [],
    merges: [],
    separate: [],
    nearDirty: []
  }
  const groups = new Map<string, TagRow[]>()

  for (const tag of tags) {
    if (dirtyNames.has(tag.name)) {
      if (tag.games > 0) {
        plan.dirty.push(tag)
      }
      continue
    }
    const key = tagVariantKey(tag.name)
    if (dirtyKeys.has(key)) {
      plan.nearDirty.push(tag)
      continue
    }
    const group = groups.get(key)
    if (group) {
      group.push(tag)
    } else {
      groups.set(key, [tag])
    }
  }

  for (const [key, group] of groups) {
    if (group.length < 2) {
      continue
    }
    const [keep, ...drop] = group.sort(byGamesDesc)
    if (KEEP_SEPARATE.has(key)) {
      plan.separate.push({ key, tags: [keep, ...drop] })
    } else {
      plan.merges.push({ key, keep, drop })
    }
  }

  plan.dirty.sort(byGamesDesc)
  plan.nearDirty.sort(byGamesDesc)
  plan.merges.sort((a, b) => byGamesDesc(a.keep, b.keep))
  return plan
}
