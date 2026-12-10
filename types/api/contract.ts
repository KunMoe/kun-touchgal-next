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

type KunResponseBody<R> = R extends NextResponse<infer B> ? B : unknown

// handler 的应答体, 含 kunRoute 的拒绝与校验失败 (字符串)
export type KunRouteBody<H> = H extends (...args: never[]) => Promise<infer R>
  ? KunResponseBody<R>
  : never

// 经过 JSON.stringify / JSON.parse 之后的形状: Date 到客户端是 ISO 字符串, 函数、symbol 没有了。
// undefined 要留着: 值可能缺席的字段 (check-in 的 number | undefined) 不能被收窄成必有
export type KunJson<T> = 0 extends 1 & T
  ? any
  : unknown extends T
    ? unknown
    : T extends Date
      ? string
      : T extends string | number | boolean | null | undefined
        ? T
        : T extends bigint | symbol | ((...args: never[]) => unknown)
          ? never
          : T extends readonly (infer U)[]
            ? KunJson<U>[]
            : { [K in keyof T]: KunJson<T[K]> }

// 成功时的应答体。失败一律是字符串, kunFetch 的返回类型自己补上 (成功体是 {} 时, 推导出来的
// 联合里的 string 已经被 {} 吸收, 看不出来)
export type KunApiOut<
  M extends KunApiMethod,
  P extends KunApiRoutePath
> = KunJson<Exclude<KunRouteBody<KunApiHandler<M, P>>, string>>

type KunApiInput<M extends KunApiMethod, P extends KunApiRoutePath> =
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
