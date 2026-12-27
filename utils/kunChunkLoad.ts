// 按需加载的分块 (import() 拉的 JS 与 CSS) 没取到。错误名由打包器的运行时写上, message 里带着分块地址,
// 不拿给用户看
export const isKunChunkLoadError = (error: unknown) =>
  error instanceof Error && error.name === 'ChunkLoadError'

const RETRY_DELAY_MS = 1000

// 交给 next/dynamic 的 loader 用: 分块没取到时隔一秒再取一次, 还不行才抛出。React.lazy 把 loader 的失败
// 记在模块级的组件上、不会再调它, 所以重取只能发生在 loader 里面。Turbopack 的运行时自己会在 0.2–0.6 秒
// 后重取一次, 这里接住比那更长的断网; 它不缓存失败, 再调一次 load 就是重新请求。
// 别的错误 (模块求值时抛的) 重来一次还是同一个结果, 原样抛出
export const kunRetryChunkLoad = <T>(load: () => Promise<T>) =>
  load().catch(async (error: unknown) => {
    if (!isKunChunkLoadError(error)) {
      throw error
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    return load()
  })
