import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { kunApiRewrites } from '~/config/api-rewrites'

const routeFile = (pathname: string) =>
  path.join(process.cwd(), 'app', pathname, 'route.ts')

describe('公开接口的旧地址', () => {
  it('只保留两个公开的 GET', () => {
    expect(kunApiRewrites).toEqual([
      {
        source: '/api/patch/introduction',
        destination: '/api/game/introduction'
      },
      { source: '/api/patch/moyu', destination: '/api/game/moyu' }
    ])
  })

  // rewrites 在文件系统路由之后才匹配: 旧地址上又有了路由文件, 改写就不会发生
  it.each(kunApiRewrites)(
    '$source 改写到存在的路由, 自己没有路由文件',
    ({ source, destination }) => {
      expect(existsSync(routeFile(destination))).toBe(true)
      expect(existsSync(routeFile(source))).toBe(false)
    }
  )
})
