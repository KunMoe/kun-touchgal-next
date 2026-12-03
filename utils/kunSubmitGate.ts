// 表单提交的单飞与收尾 (T63)。纯逻辑放在这里, components/kun/form/KunForm.tsx 只负责接线:
// 仓库没有 DOM 测试层, 写在组件里的规则没法被单测守住。
//
// 两条教训各只写在这里一次:
// - 置位必须同步发生在第一个 await 之前 (#76)。拿 React state 当守卫时, 两次点击之间还没有
//   重渲染, 第二次读到的仍是旧值
// - 离开必须放在 finally (#84)。否则处理函数抛一次错, 之后的提交就全部被守卫锁死

export interface KunSubmitGate {
  readonly busy: boolean
  // 进得去返回 true 并置位; 已经有一次提交在途返回 false
  tryEnter(): boolean
  leave(): void
}

export const createKunSubmitGate = (): KunSubmitGate => {
  let busy = false
  return {
    get busy() {
      return busy
    },
    tryEnter() {
      if (busy) {
        return false
      }
      busy = true
      return true
    },
    leave() {
      busy = false
    }
  }
}

interface KunSubmitEvent {
  target: unknown
  currentTarget: unknown
  preventDefault(): void
}

interface KunSubmitOptions<E> {
  // 调用方自己知道的在途 (验证码弹窗之后才发出的请求、useTransition): 为真时这次提交丢弃
  isPending: boolean
  onSubmit: (event: E) => void | Promise<void>
  // 只有处理函数返回 Promise 时才会被调用: 同步的处理函数没有「在途」可言
  onPendingChange: (pending: boolean) => void
  // 处理函数自己没接住的异常。组件里的 kunErrorHandler / catch 照旧负责业务失败, 这里只是兜底
  onError: (error: unknown) => void
}

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as PromiseLike<unknown> | undefined)?.then === 'function'

export const runKunSubmit = async <E extends KunSubmitEvent>(
  gate: KunSubmitGate,
  event: E,
  { isPending, onSubmit, onPendingChange, onError }: KunSubmitOptions<E>
): Promise<void> => {
  // 子表单 (渲染在 portal 里的弹窗) 的 submit 沿 React 树冒泡上来: 不是这个表单的提交,
  // 连 preventDefault 也不替它做
  if (event.target !== event.currentTarget) {
    return
  }
  // 浏览器的默认提交 (整页 GET / POST 导航) 从来不是这里要的
  event.preventDefault()
  if (isPending || !gate.tryEnter()) {
    return
  }

  let reported = false
  try {
    const result = onSubmit(event)
    if (isThenable(result)) {
      reported = true
      onPendingChange(true)
      await result
    }
  } catch (error) {
    onError(error)
  } finally {
    gate.leave()
    if (reported) {
      onPendingChange(false)
    }
  }
}
