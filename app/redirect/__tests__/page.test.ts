import { beforeEach, describe, expect, it, vi } from 'vitest'

// 跳转页的倒计时秒数由服务端读出、作为 prop 下发: 倒计时只在挂载那一刻采样一次, 值必须在那之前
// 就定下来。这里从页面一路走到 Redis / 库的 mock, 中间的读取器与回落都是真的

const { getKvMock, setKvMock, findSettingMock, kunLogMock } = vi.hoisted(
  () => ({
    getKvMock: vi.fn(),
    setKvMock: vi.fn(),
    findSettingMock: vi.fn(),
    kunLogMock: vi.fn()
  })
)

vi.mock('~/lib/redis', () => ({ getKv: getKvMock, setKv: setKvMock }))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_setting: { first: findSettingMock }
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: kunLogMock }))

// 子组件只作为元素类型出现, 不渲染; 替换掉以免拉进整套客户端组件
vi.mock('~/components/redirect/Container', () => ({
  KunRedirectContainer: vi.fn(() => null)
}))

import RedirectPage, { dynamic } from '~/app/redirect/page'
import { KunRedirectContainer } from '~/components/redirect/Container'
import { kunFactoryRedirectConfig } from '~/config/redirect'

interface RenderedElement {
  type: unknown
  props: Record<string, unknown>
}

const render = async () => (await RedirectPage()) as RenderedElement

beforeEach(() => {
  vi.resetAllMocks()
  getKvMock.mockResolvedValue(null)
  findSettingMock.mockResolvedValue(null)
})

describe('/redirect 页面', () => {
  // 数据链里没有动态 API: 不声明的话构建期的探测渲染会去读库, 值还会被烤进静态页
  it('声明为动态渲染', () => {
    expect(dynamic).toBe('force-dynamic')
  })

  it('把后台保存的延时作为 prop 交给容器', async () => {
    getKvMock.mockResolvedValue(
      JSON.stringify({
        enableRedirect: true,
        excludedDomains: [],
        delaySeconds: 10
      })
    )

    const element = await render()

    expect(element.type).toBe(KunRedirectContainer)
    expect(element.props).toEqual({ delaySeconds: 10 })
  })

  it('延时为 0 也原样下发 (不倒计时), 不被当成没有值', async () => {
    findSettingMock.mockResolvedValue({
      key: 'redirect',
      value: { enableRedirect: true, excludedDomains: [], delaySeconds: 0 }
    })

    expect((await render()).props).toEqual({ delaySeconds: 0 })
  })

  // 这一页在下载的必经之路上: 设置读不到时照常打开, 用出厂默认的延时, 并留一条日志
  it.each([
    [
      'Redis',
      () => getKvMock.mockRejectedValue(new Error('redis down')),
      'redis down'
    ],
    [
      '库',
      () => findSettingMock.mockRejectedValue(new Error('db down')),
      'db down'
    ]
  ])('%s 读不到时按出厂默认的延时渲染', async (_name, arrange, message) => {
    arrange()

    expect((await render()).props).toEqual({
      delaySeconds: kunFactoryRedirectConfig.delaySeconds
    })
    expect(kunLogMock).toHaveBeenCalledTimes(1)
    expect(kunLogMock).toHaveBeenCalledWith(
      'site.redirect_config_fallback',
      {},
      expect.objectContaining({ message })
    )
  })
})
