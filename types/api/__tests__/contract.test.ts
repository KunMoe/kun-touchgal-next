import { describe, expectTypeOf, it } from 'vitest'
import {
  kunFetchFormData,
  kunFetchGet,
  kunFetchPost,
  kunFetchPut
} from '~/utils/kunFetch'
import type {
  KunApiBody,
  KunApiInput,
  KunApiMethod,
  KunApiOut,
  KunApiPath,
  KunApiQuery,
  KunApiRawOut,
  KunJson
} from '~/types/api/contract'
import type { KunIsoDate } from '~/types/date'

// 出入参契约的金丝雀 (T73), 由 pnpm typecheck 执行; 运行时这里什么也不做。
// 形状断言里的端点都是曾经被调用点写错过的: 推导一旦退化 (kunRoute 的返回类型被改宽、KunJson
// 写错), 这里先红

type IsExactly<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false

// 推不出来的出参: any、unknown、never, 或者只剩一个 object (回调的返回类型被注成 KunRouteResult)。
// object 要按全等判: {} 与全可选的对象 (没有重复时的 { uniqueId?: undefined }) 和 object 互相可赋值
type IsOpaque<T> = 0 extends 1 & T
  ? true
  : unknown extends T
    ? true
    : [T] extends [never]
      ? true
      : IsExactly<T, object>

type OpaqueOf<M extends KunApiMethod> = {
  [P in KunApiPath<M>]: IsOpaque<KunApiOut<M, P>> extends true
    ? `${M} ${P}`
    : never
}[KunApiPath<M>]

// 出参里任何一层是 any: handler 里一个 as any 就让调用点对那个字段什么都不查。
// 递归的 DTO (评论的回复) 展开不完, 只看前 6 层
type Depth = [never, 0, 1, 2, 3, 4, 5]
type HasAny<T, D extends number = 6> = [D] extends [never]
  ? false
  : 0 extends 1 & T
    ? true
    : T extends readonly (infer U)[]
      ? HasAny<U, Depth[D]>
      : T extends object
        ? true extends { [K in keyof T]-?: HasAny<T[K], Depth[D]> }[keyof T]
          ? true
          : false
        : false

type AnyInsideOf<M extends KunApiMethod> = {
  [P in KunApiPath<M>]: true extends HasAny<KunApiOut<M, P>>
    ? `${M} ${P}`
    : never
}[KunApiPath<M>]

// 原始 handler 成功体里不能带着裸 Date (D08-R02 / P01-03): 日期必须经 toKunIsoDate 转成
// KunIsoDate, 否则 RSC 与 JSON / Redis 缓存产出不同形态。只看前 6 层 (同 HasAny)
type HasDate<T, D extends number = 6> = [D] extends [never]
  ? false
  : 0 extends 1 & T
    ? false
    : T extends Date
      ? true
      : T extends readonly (infer U)[]
        ? HasDate<U, Depth[D]>
        : T extends object
          ? true extends { [K in keyof T]-?: HasDate<T[K], Depth[D]> }[keyof T]
            ? true
            : false
          : false

type DateInsideOf<M extends KunApiMethod> = {
  [P in KunApiPath<M>]: true extends HasDate<KunApiRawOut<M, P>>
    ? `${M} ${P}`
    : never
}[KunApiPath<M>]

// 入参里推成 unknown 的键: 客户端交什么都编译得过。z.coerce.* 要带类型参数 (kunId 的写法),
// z.preprocess 的回调参数要标注类型; 布尔开关不用 z.coerce.boolean (它把 'false' 当成 true)
type UnknownKeys<T> = T extends object
  ? { [K in keyof T]-?: unknown extends T[K] ? K : never }[keyof T]
  : never

type UnknownInputOf<M extends KunApiMethod> = {
  [P in KunApiPath<M>]: unknown extends KunApiInput<M, P>
    ? never
    : `${M} ${P} ${UnknownKeys<KunApiInput<M, P>> & string}`
}[KunApiPath<M>]

interface KunJsonNode {
  id: number
  at: Date
  children: KunJsonNode[]
}

describe('出参从 handler 推导', () => {
  it('只有登记过的几个端点推不出来 (由 tsc 检查)', () => {
    // 两个 HTML 页面 (邮箱变更的撤销链接)、一个重定向 (一键退订地址的 GET) 与两个只回字符串的停用桩。
    // 新冒出来的一条多半是 kunRoute 的返回类型或某个 handler 的返回注解把出参抹掉了
    expectTypeOf<
      OpaqueOf<'GET'> | OpaqueOf<'POST'> | OpaqueOf<'PUT'> | OpaqueOf<'DELETE'>
    >().toEqualTypeOf<
      | 'GET /user/setting/email/revert'
      | 'POST /user/setting/email/revert'
      | 'GET /auth/email-notice/one-click'
      | 'POST /message'
      | 'POST /upload/resource'
    >()
  })

  it('出参的任何一层都没有 any (由 tsc 检查)', () => {
    expectTypeOf<
      | AnyInsideOf<'GET'>
      | AnyInsideOf<'POST'>
      | AnyInsideOf<'PUT'>
      | AnyInsideOf<'DELETE'>
    >().toEqualTypeOf<never>()
  })

  it('handler 原始出参的任何一层都没有裸 Date (由 tsc 检查)', () => {
    expectTypeOf<
      | DateInsideOf<'GET'>
      | DateInsideOf<'POST'>
      | DateInsideOf<'PUT'>
      | DateInsideOf<'DELETE'>
    >().toEqualTypeOf<never>()
  })

  it('曾经写错过的端点按实际应答推出 (由 tsc 检查)', () => {
    // 成功体是 {}, 不是调用点曾经声明的整条评论
    expectTypeOf<
      KunApiOut<'PUT', '/admin/comment/shadow-ban'>
    >().toEqualTypeOf<{}>()
    // 没有重复时回 {}: uniqueId 不是必有的
    expectTypeOf<KunApiOut<'GET', '/edit/duplicate'>>().toEqualTypeOf<
      { uniqueId?: undefined } | { uniqueId: string }
    >()
    // 两个分支各是各的形状, 由 require2FA 区分
    expectTypeOf<KunApiOut<'POST', '/auth/login'>>()
      .extract<{ require2FA: true }>()
      .toEqualTypeOf<{
        id: number
        name: string
        avatar: string
        require2FA: true
      }>()
    expectTypeOf<KunApiOut<'POST', '/auth/login'>>()
      .exclude<{ require2FA: true }>()
      .toHaveProperty('dailyUploadMb')
      .toEqualTypeOf<{ used: number; limit: number }>()
    // 服务端经 toKunIsoDate 产出 KunIsoDate, 经 JSON 往返后仍保留品牌
    expectTypeOf<
      KunApiOut<'GET', '/admin/oidc'>[number]['created']
    >().toEqualTypeOf<KunIsoDate>()
    // 签到加的分曾经推成 number | undefined (randomNormalInt 循环之后隐式返回)
    expectTypeOf<KunApiOut<'POST', '/user/status/check-in'>>().toEqualTypeOf<{
      randomMoemoepoints: number
    }>()
    // 游客分支曾经没有 backupCodeLength, 安全设置页的备用码数量显示成空
    expectTypeOf<KunApiOut<'GET', '/user/setting/2fa/status'>>().toEqualTypeOf<{
      enabled: boolean
      hasSecret: boolean
      backupCodeLength: number
    }>()
    // handler 判过 vndbId 非空才回出, 出参的类型要带上这条判断
    expectTypeOf<
      KunApiOut<'POST', '/edit/vndb/relation'>['vndbId']
    >().toEqualTypeOf<string>()
    // 与详情页的会社列表同形 (调用点把它整条换进 GameTermEditor 的 items)
    expectTypeOf<
      KunApiOut<'POST', '/game/introduction/company/fetch'>['companies']
    >().toEqualTypeOf<
      { id: number; name: string; count: number; alias: string[] }[]
    >()
    // 递归的 DTO (评论的回复) 展开之后仍有类型, 不是 any
    expectTypeOf<
      KunApiOut<
        'GET',
        '/game/comment'
      >['comments'][number]['reply'][number]['reply'][number]['created']
    >().toEqualTypeOf<KunIsoDate>()
  })
})

describe('KunJson', () => {
  it('按 JSON 往返之后的形状换算 (由 tsc 检查)', () => {
    expectTypeOf<KunJson<Date>>().toEqualTypeOf<string>()
    // KunIsoDate 品牌在 JSON 往返后原样保留
    expectTypeOf<KunJson<KunIsoDate>>().toEqualTypeOf<KunIsoDate>()
    // undefined 留着: 值可能缺席的字段不能被收窄成必有
    expectTypeOf<KunJson<number | undefined>>().toEqualTypeOf<
      number | undefined
    >()
    expectTypeOf<KunJson<{ a: string | null }>>().toEqualTypeOf<{
      a: string | null
    }>()
    expectTypeOf<KunJson<{ at: Date[] }>>().toEqualTypeOf<{ at: string[] }>()
    expectTypeOf<
      KunJson<{ nested: { at: Date; n?: number } }>
    >().toEqualTypeOf<{ nested: { at: string; n?: number } }>()
    expectTypeOf<KunJson<{ f: () => void }>>().toEqualTypeOf<{ f: never }>()
    // 带 toJSON 的 (Prisma 的 Decimal) 按它的返回值
    expectTypeOf<
      KunJson<{ price: { toJSON(): string; scale: number } }>
    >().toEqualTypeOf<{ price: string }>()
    expectTypeOf<
      KunJson<KunJsonNode>['children'][number]['children'][number]['at']
    >().toEqualTypeOf<string>()
    expectTypeOf<KunJson<unknown>>().toEqualTypeOf<unknown>()
    // any 原样透出, 不被映射成 {}
    expectTypeOf<KunJson<any>>().toBeAny()
  })
})

describe('入参从 schema 推导', () => {
  it('写了 input 的路由, 每个键都推得出类型 (由 tsc 检查)', () => {
    expectTypeOf<
      | UnknownInputOf<'GET'>
      | UnknownInputOf<'POST'>
      | UnknownInputOf<'PUT'>
      | UnknownInputOf<'DELETE'>
    >().toEqualTypeOf<never>()
  })

  it('请求体是 z.input, 查询参数的值还得是 string | number (由 tsc 检查)', () => {
    expectTypeOf<
      KunApiBody<'PUT', '/admin/comment/shadow-ban'>
    >().toEqualTypeOf<{ commentId: number; status: 0 | 2 }>()
    // 按键取值只看 schema 的那一半; 赋值时另受索引签名约束 (见下面 undefined 的用例)
    expectTypeOf<KunApiQuery<'GET', '/admin/appeal'>['status']>().toEqualTypeOf<
      'all' | 'pending' | 'approved' | 'rejected' | undefined
    >()
    // 没写 input 的路由与原来一样宽松
    expectTypeOf<
      KunApiQuery<'GET', '/user/setting/2fa/status'>
    >().toEqualTypeOf<Record<string, string | number>>()
  })
})

// kunFetch 的两个签名怎么选 (由 tsc 检查; 不调用)。只看能不能编译过的调用写成 void
export const kunFetchContractProbe = async (
  id: number,
  create: boolean,
  folder: KunApiBody<'POST', '/user/profile/favorite/folder'>
) => {
  const typed = await kunFetchPut('/admin/comment/shadow-ban', {
    commentId: 1,
    status: 2
  })
  expectTypeOf(typed).toEqualTypeOf<{} | string>()

  // @ts-expect-error status 只能是 0 或 2
  void kunFetchPut('/admin/comment/shadow-ban', { commentId: 1, status: 1 })
  // @ts-expect-error 缺必填的 commentId
  void kunFetchPut('/admin/comment/shadow-ban', { status: 2 })
  // @ts-expect-error 地址拼错: 字面量不会落到不查路由的签名上
  void kunFetchGet('/admin/comentt')
  // @ts-expect-error 方法不对: /auth/login 只有 POST
  void kunFetchGet('/auth/login')
  const status = undefined
  // @ts-expect-error 查询值 undefined 会被拼成字面的 'undefined'
  void kunFetchGet('/admin/appeal', { page: 1, limit: 30, status })
  // @ts-expect-error 有必填项的请求体不能整个不传
  void kunFetchPut('/admin/comment/shadow-ban')
  // @ts-expect-error 有必填项的查询参数不能整个不传
  void kunFetchGet('/admin/appeal')
  // 没写 input 的路由照旧可以不传
  void kunFetchGet('/user/setting/2fa/status')
  const either = create ? '/user/profile/favorite/folder' : '/user/appeal'
  // @ts-expect-error 两个地址的联合: 请求体只对得上其中一条也会放行, 所以两个签名都不收
  void kunFetchPost(either, folder)
  // @ts-expect-error multipart 的路由不能发 JSON (Blob 经 JSON.stringify 成了 {})
  void kunFetchPost('/user/image', { image: new Blob() })
  // @ts-expect-error JSON 的路由不能发 multipart
  void kunFetchFormData('/auth/login', new FormData())
  const uploaded = await kunFetchFormData('/user/image', new FormData())
  expectTypeOf(uploaded).toEqualTypeOf<{ imageLink: string } | string>()
  // @ts-expect-error 带动态段的路由键不是能请求的地址
  void kunFetchPut('/message/conversation/[id]/read')

  // 动态段的地址走不查路由的签名, 照旧自己写 <T>
  const dynamic = await kunFetchGet<{ x: number }>(
    `/message/conversation/${id}`
  )
  expectTypeOf(dynamic).toEqualTypeOf<{ x: number } | string>()
  const untyped = await kunFetchPost(`/message/conversation/${id}/read`)
  expectTypeOf(untyped).toEqualTypeOf<unknown>()

  // 字面量写了 <T> 也解析到不查路由的签名 (这种写法由 lint 的 kun/inv-api-01 拦)
  const legacy = await kunFetchGet<{ y: 1 }>('/admin/appeal')
  expectTypeOf(legacy).toEqualTypeOf<{ y: 1 } | string>()
}
