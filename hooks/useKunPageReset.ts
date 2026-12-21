import { useMemo } from 'react'

type Setter<T> = (value: T) => void

// 同一个 setter 恒返回同一个包装函数: 包装结果要交给 memo 过的 FilterBar, 每次渲染都新建
// 一个闭包的话, 它的浅比较永远不相等 (搜索页每按一个键就重渲染一次整条筛选栏)
export const createKunPageReset = (setPage: Setter<number>) => {
  const wrappedSetters = new WeakMap<Setter<never>, Setter<never>>()

  return <T>(setter: Setter<T>): Setter<T> => {
    const existing = wrappedSetters.get(setter)
    if (existing) {
      return existing as Setter<T>
    }

    const wrapped = (value: T) => {
      setPage(1)
      setter(value)
    }
    wrappedSetters.set(setter, wrapped)
    return wrapped
  }
}

// 列表容器的「改筛选就回到第 1 页」: withPageReset(setX) 可以直接写在 JSX 里, 引用跨渲染不变。
// 只传 useState 给的 setter; 就地写的箭头函数每次渲染都是新的, 包了也稳定不下来
export const useKunPageReset = (setPage: Setter<number>) =>
  useMemo(() => createKunPageReset(setPage), [setPage])
