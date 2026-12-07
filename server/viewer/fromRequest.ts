import { createViewerContext } from './context'
import type { NextRequest } from 'next/server'
import type { ViewerContext } from './context'

const contexts = new WeakMap<NextRequest, ViewerContext>()

// Route Handler 用。同一个请求对象只建一个上下文: kunRoute 先经 verifyHeaderCookie 解析出
// actor, handler 再取可见性时拿到的是同一个上下文, 会话只校验一次
export const viewerContextFromRequest = (req: NextRequest) => {
  let context = contexts.get(req)
  if (!context) {
    context = createViewerContext(req.headers.get('cookie') ?? '')
    contexts.set(req, context)
  }
  return context
}

// 这个请求已经解析出的会话结论 (三态)。只读已建好的上下文, 不为此新建: 还没人读过这个请求的
// 会话就没有结论
export const viewerSessionOfRequest = (req: NextRequest) =>
  contexts.get(req)?.session()
