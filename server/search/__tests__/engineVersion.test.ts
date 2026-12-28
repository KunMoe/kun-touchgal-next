import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { isSupportedEngineVersion } from '~/server/search/settings'

// compose.yaml 钉的 Meilisearch 版本。引擎拒绝打开别的版本写下的数据目录 (patch 版本不同也一样,
// v1.60.1 → v1.60.2 实测启动即退出), 所以镜像只钉精确版本 (vX.Y 这类会移动的标签一 pull 就起不来),
// 卷名带同一个版本号: 换版本就是换一个空卷、从 PG 重建索引, 旧卷留着回滚。
// 这里变红多半是只改了镜像: 卷名跟着改, 再按 .claude/rules/search-engine-upgrade.md 重建与重新校准阈值
const compose = readFileSync(join(process.cwd(), 'compose.yaml'), 'utf8')

const imageTag = /^\s+image:\s*getmeili\/meilisearch:(\S+)\s*$/m.exec(
  compose
)?.[1]
const mountedVolume = /^\s+-\s*([\w-]+):\/meili_data\s*$/m.exec(compose)?.[1]
const declaredVolumes = [
  ...(/^volumes:\n((?:[ \t]+.*\n?)*)/m.exec(compose)?.[1] ?? '').matchAll(
    /^ {2}([\w-]+):/gm
  )
].map((match) => match[1])

describe('compose.yaml 的 Meilisearch 版本', () => {
  it('镜像钉精确版本 (vX.Y.Z)', () => {
    expect(imageTag).toMatch(/^v\d+\.\d+\.\d+$/)
  })

  it('满足索引定义要求的最低版本', () => {
    expect(isSupportedEngineVersion(imageTag?.slice(1) ?? '')).toBe(true)
  })

  it('数据卷名带同一个版本号, 并在顶层 volumes 里声明', () => {
    const expected = `meili_data_${imageTag?.replace(/\./g, '_')}`

    expect(mountedVolume).toBe(expected)
    expect(declaredVolumes).toEqual([expected])
  })
})
