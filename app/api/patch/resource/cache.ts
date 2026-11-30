import { createHash } from 'crypto'
import {
  PATCH_RESOURCE_DETAIL_CACHE_DURATION,
  PATCH_RESOURCE_DETAIL_VERSION_DURATION
} from '~/config/cache'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  kunExpiringVersion,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { PatchResource } from '~/types/api/patch'

const PATCH_RESOURCE_DETAIL_CACHE_KEY_PREFIX = 'patch:resource:detail'
// 本缓存装 status=0 的全部 section (get.ts 的公开查询不按 section 过滤), 而资源列表
// 只列 section='patch', 故版本号不复用列表的任何全局键 (复用全站 stats 版本会让任一
// 下载/点赞冲掉全站详情缓存); 版本键按 patch 分片, 失效信号与缓存键同粒度,
// A 补丁的写入不冲掉 B 补丁的缓存。分片键带 TTL 才不会随 patch 数无界积累, 所以是
// expiring: 缺失时铸造随机新命名空间, 不回落固定值 (见 server/cache/versionScope.ts)
const patchResourceDetailVersion = (patchId: number) =>
  kunVersionScope(
    'patch:resource:detail:version',
    kunExpiringVersion(PATCH_RESOURCE_DETAIL_VERSION_DURATION),
    patchId
  )

export const patchResourceDetailCache = createKunJsonCache<PatchResource[]>({
  namespace: 'patch:resource:detail',
  ttlSeconds: PATCH_RESOURCE_DETAIL_CACHE_DURATION,
  singleflight: true
})

// 任何改动该 patch 下 status=0 资源的 mutation (不分 section, 含点赞/下载计数)
// 须在提交后调用; 版本号一变, 对应缓存键自动失效。section='patch' 的变更另需调用
// invalidateResourceListCache
export const invalidatePatchResourceDetailCache = (patchId: number) =>
  bumpKunVersions([patchResourceDetailVersion(patchId)])

export const getPatchResourceDetailCacheKey = async (patchId: number) => {
  const version = await readKunVersion(patchResourceDetailVersion(patchId))
  if (version === null) {
    return null
  }

  const parts = [version, String(patchId)].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${PATCH_RESOURCE_DETAIL_CACHE_KEY_PREFIX}:${hash}`
}
