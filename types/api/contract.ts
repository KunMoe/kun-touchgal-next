import type { NextResponse } from 'next/server'
import type { KunApiRouteModules } from '~/types/api/routes.gen'

// 客户端经 kunFetch 访问内部 API 时的出入参 (T73), 只在类型上。
// 出参从 route.ts 里 handler 的类型推出 (kunRoute 的返回类型带着它), 再换成经过 JSON 之后的形状;
// 入参是 kunRoute 的 input schema 的 z.input。服务端改了返回形状, tsc 就点名受影响的调用点。
// 只给客户端用: app/api、server、lib、utils/actions 导入它, handler 的返回类型会依赖它自己的推导
// (TS7022), lint 的 kun/inv-api-02 拦

export type KunApiRoutePath = keyof KunApiRouteModules

export type KunApiMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

// 导出了方法 M 的路由
export type KunApiPath<M extends KunApiMethod> = {
  [P in KunApiRoutePath]: M extends keyof KunApiRouteModules[P] ? P : never
}[KunApiRoutePath]

type KunApiHandler<M extends KunApiMethod, P extends KunApiRoutePath> =
  KunApiRouteModules[P] extends Record<M, infer H> ? H : never

// kunFetch 按地址取路由签名时可用的路径: 带动态段的 ('/message/conversation/[id]') 不是能请求的
// 地址, 不收; 入参是 multipart (kunRoute 的 form: true) 的只给 kunFetchFormData, 其余只给发 JSON
// 与查询串的四个函数。动态段的路由仍可写进 KunApiOut, 给拼地址的调用点当 <T>
// 没有这个标记的 handler 按 JSON 算 (kunRoute 之外写出来的, 与原来一样)
type KunApiIsForm<M extends KunApiMethod, P extends KunApiRoutePath> =
  KunApiHandler<M, P> extends { readonly __kunForm?: false } ? false : true

type KunApiFetchPath<M extends KunApiMethod, Form extends boolean> = {
  [P in KunApiPath<M>]: P extends `${string}[${string}`
    ? never
    : KunApiIsForm<M, P> extends Form
      ? P
      : never
}[KunApiPath<M>]

export type KunApiJsonPath<M extends KunApiMethod> = KunApiFetchPath<M, false>

export type KunApiFormPath = KunApiFetchPath<'POST', true>

type KunResponseBody<R> = R extends NextResponse<infer B> ? B : unknown

// handler 的应答体, 含 kunRoute 的拒绝与校验失败 (字符串)
export type KunRouteBody<H> = H extends (...args: never[]) => Promise<infer R>
  ? KunResponseBody<R>
  : never

// 经过 JSON.stringify / JSON.parse 之后的形状: 带 toJSON 的 (Date、Prisma 的 Decimal) 换成它的返回值,
// 函数、symbol 没有了。undefined 要留着: 值可能缺席的字段不能被收窄成必有。
// 库里 varchar(n) 列读出来的类型是带长度标记的 string, 标记不带给客户端 (手写的值赋不进去)
export type KunJson<T> = 0 extends 1 & T
  ? any
  : unknown extends T
    ? unknown
    : T extends { readonly __varcharLength: number }
      ? string
      : T extends { toJSON(): infer J }
        ? KunJson<J>
        : T extends string | number | boolean | null | undefined
          ? T
          : T extends bigint | symbol | ((...args: never[]) => unknown)
            ? never
            : T extends readonly (infer U)[]
              ? KunJson<U>[]
              : { [K in keyof T]: KunJson<T[K]> }

// handler 成功体的原始形状 (经 JSON 往返之前), 供契约测试核对服务端没有直接吐出裸 Date
export type KunApiRawOut<
  M extends KunApiMethod,
  P extends KunApiRoutePath
> = Exclude<KunRouteBody<KunApiHandler<M, P>>, string>

// 成功时的应答体。失败一律是字符串, kunFetch 的返回类型自己补上 (成功体是 {} 时, 推导出来的
// 联合里的 string 已经被 {} 吸收, 看不出来)
export type KunApiOut<
  M extends KunApiMethod,
  P extends KunApiRoutePath
> = KunJson<KunApiRawOut<M, P>>

export type KunApiInput<M extends KunApiMethod, P extends KunApiRoutePath> =
  KunApiHandler<M, P> extends { readonly __kunInput?: infer I } ? I : unknown

// GET / DELETE 的查询参数。路由没写 input 时与原来一样宽松。写了的, 键与必填项按 schema 查,
// 值还得是 string | number (kunFetch 逐个 String() 进地址, undefined 会变成字面的 'undefined');
// 代价是可选键拼错了查不出来 (索引签名放行多余的键)
export type KunApiQuery<M extends 'GET' | 'DELETE', P extends KunApiPath<M>> =
  unknown extends KunApiInput<M, P>
    ? Record<string, string | number>
    : KunApiInput<M, P> & Record<string, string | number>

// POST / PUT 的 JSON 请求体
export type KunApiBody<M extends 'POST' | 'PUT', P extends KunApiPath<M>> =
  unknown extends KunApiInput<M, P>
    ? Record<string, unknown>
    : KunApiInput<M, P>
