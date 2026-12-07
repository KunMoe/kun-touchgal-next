'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { isKunTransportFailure, kunFetchGet } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { useInstance } from '@milkdown/react'
import { editorViewCtx } from '@milkdown/kit/core'
import { usePluginViewContext } from '@prosemirror-adapter/react'
import { slashFactory, SlashProvider } from '@milkdown/kit/plugin/slash'
import toast from 'react-hot-toast'
import { useDebounce } from 'use-debounce'
import { linkSchema } from '@milkdown/preset-commonmark'
import { KunMentionUserList } from '~/components/kun/MentionUserList'
import { cn } from '~/utils/cn'
import type { Ctx } from '@milkdown/kit/ctx'

export const slash = slashFactory('Commands')

export const MentionsListDropdown = () => {
  const ref = useRef<HTMLDivElement>(null)
  const slashProvider = useRef<SlashProvider>(null)
  const [users, setUsers] = useState<KunUser[]>([])
  const [isPending, startTransition] = useTransition()

  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery] = useDebounce(searchQuery, 500)

  const { view, prevState } = usePluginViewContext()
  const [loading, get] = useInstance()
  const action = useCallback(
    (fn: (ctx: Ctx) => void) => {
      if (loading) return
      get().action(fn)
    },
    [loading]
  )

  useEffect(() => {
    if (!view) {
      return
    }

    const currentTextBlockContent = slashProvider.current?.getContent(view)
    const lastAtIndex = currentTextBlockContent?.lastIndexOf('@') ?? -1

    if (
      lastAtIndex >= 0 &&
      currentTextBlockContent &&
      currentTextBlockContent.length
    ) {
      const mentionText = currentTextBlockContent.slice(lastAtIndex + 1)
      setSearchQuery(mentionText)
    }
  }, [view, prevState])

  useEffect(() => {
    const div = ref.current
    if (loading || !div) {
      return
    }
    slashProvider.current = new SlashProvider({
      content: div,
      shouldShow(this: SlashProvider, view) {
        const currentTextBlockContent = this.getContent(view)
        if (!currentTextBlockContent) return false

        const lastAtIndex = currentTextBlockContent.lastIndexOf('@')
        if (lastAtIndex < 0) return false

        const atContent = currentTextBlockContent.slice(lastAtIndex)
        // /\s$/ matches `\u00A0`, `\u3000`, `\u2009` etc. Cannot use endsWith(' ')
        if (/\s/.test(atContent)) {
          return false
        }

        return true
      }
    })

    return () => {
      slashProvider.current?.destroy()
    }
  }, [loading])

  useEffect(() => {
    slashProvider.current?.update(view, prevState)
  })

  // 焦点进出编辑区不产生事务, 上面的 update 只在视图更新时才跑: shouldShow 经 getContent
  // 已经要求「焦点在编辑区或下拉框里」, 但失焦之后没有人再判一次, 下拉框就一直开着。
  // 这里在焦点变化时自己判: 移出时等焦点落定 (focusout 的当下 activeElement 还是 body),
  // 编辑区与下拉框都没有焦点就收起; 回到编辑区时让 SlashProvider 重判一次 (不带 prevState
  // 的 update 不会因「文档与选区都没变」被跳过), 插入点还在 @ 查询里就重新出现
  useEffect(() => {
    const div = ref.current
    if (loading || !view || !div) {
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const onFocusOut = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!view.hasFocus() && !div.contains(document.activeElement)) {
          slashProvider.current?.hide()
        }
      })
    }
    const onFocusIn = () => slashProvider.current?.update(view)
    view.dom.addEventListener('focusout', onFocusOut)
    view.dom.addEventListener('focusin', onFocusIn)
    div.addEventListener('focusout', onFocusOut)
    return () => {
      clearTimeout(timer)
      view.dom.removeEventListener('focusout', onFocusOut)
      view.dom.removeEventListener('focusin', onFocusIn)
      div.removeEventListener('focusout', onFocusOut)
    }
  }, [loading, view])

  const onMentionItemClick = (userId: number) => {
    action((ctx) => {
      const view = ctx.get(editorViewCtx)
      const { dispatch, state } = view
      const { from, $from } = state.selection

      // 只在插入点之前的文字里找 @ (与 SlashProvider.getContent 一样用 \uFFFC 顶替行内的叶子
      // 节点, 一个字符对应一个位置): 拿整段的 textContent 算, 插入点后面还有字时替换的起点会
      // 往前错, 把 @ 前面的字一起删掉
      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        undefined,
        '\uFFFC'
      )
      const untilAt = textBefore.lastIndexOf('@')
      const offset = textBefore.length - untilAt
      const user = users.find((u) => u.id === userId)

      if (user?.name) {
        const link = linkSchema
          .type(ctx)
          .create({ href: `/user/${user.id}/comment` })
        // 链接只包住 @用户名, 后面的空格不带链接、插入点落在空格之后。链接 mark 没写 inclusive
        // (ProseMirror 默认为 true), 插入点挨着链接末尾时, 接着键入或用输入法打的字都会进链接
        const node = [
          state.schema.text(`@${user.name}`, [link]),
          state.schema.text(' ')
        ]

        if (untilAt >= 0) {
          const tr = state.tr.replaceWith(from - offset, from, node)
          dispatch(tr)
          view.focus()
        }
      } else {
        toast.error(`用户 ID 为 ${userId} 用户的用户名为空`)
      }
    })
  }

  useEffect(() => {
    // 服务端 schema 限制 query 最长 20, 超长必然失败, 不发请求
    if (
      !debouncedQuery.length ||
      debouncedQuery.length > 20 ||
      /\s/.test(debouncedQuery)
    ) {
      setUsers([])
      return
    }

    let cancelled = false
    startTransition(async () => {
      try {
        const response = await kunFetchGet<KunResponse<KunUser[]>>(
          '/user/mention/search',
          { query: debouncedQuery }
        )
        // 输入过程中的自动搜索: 请求没得到 2xx 应答 (断网、网关错误) 静默即可, 处理器的拒绝照常提示
        if (!cancelled && !isKunTransportFailure(response)) {
          kunErrorHandler(response, setUsers)
        }
      } catch {
        // 同上, 不打断输入
      }
    })
    return () => {
      cancelled = true
    }
  }, [debouncedQuery])

  return (
    // 在下拉框里按下鼠标不夺走编辑区的焦点: 选项要等 click 才选中, 按下时焦点若落到下拉框
    // 之外 (Safari 点击不一定把焦点给被点的元素, 可能落到 body), 上面的失焦判定会在抬起之前
    // 把它收起, 这次点击就落空了。要用捕获阶段: 选项 (react-aria) 的 mousedown 会停止冒泡
    <div
      ref={ref}
      aria-expanded="false"
      onMouseDownCapture={(e) => e.preventDefault()}
      className={cn(
        `absolute data-[show='false']:hidden z-10`,
        'w-full px-1 py-2 shadow max-w-64 bg-background border-small rounded-small border-default-200 dark:border-default-100'
      )}
    >
      <KunMentionUserList
        isPending={isPending}
        users={users}
        onSelect={(user) => onMentionItemClick(user.id)}
      />
    </div>
  )
}
