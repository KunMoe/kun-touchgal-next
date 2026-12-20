'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { isKunImeEnter } from '~/utils/kunKeyboard'
import { createKunSubmitGate, runKunSubmit } from '~/utils/kunSubmitGate'
import type { ComponentPropsWithoutRef, FormEvent, KeyboardEvent } from 'react'
import type { KunButtonProps } from '~/components/ui/Button'
import type { KunIconOnlyName } from '~/components/ui/buttonClass'

// 表单提交的唯一入口 (T63)。页面上不直接写 <form> (lint 的 kun/inv-form-01 执法; 带 action 的
// 原生提交除外): 没有 onSubmit 的 <form> 在只有一个文本字段时, 回车走浏览器的隐式提交, 整页
// 导航到 ?字段=值 (找回密码表单这样潜伏了 23 个月, D10-01)。
//
// 这个组件定下四件事, 调用方不用再各写一遍:
// - 提交只有 submit 事件这一个入口, 恒 preventDefault; 点提交按钮与在单行字段里按回车走同一条路
// - 单飞: 上一次提交的 Promise 没结束、或调用方说还在途 (isPending) 时, 新的提交直接丢弃。
//   正确性靠这里, 不靠按钮是否禁用 (KunButton 在途时仍可聚焦、不落原生 disabled)
// - 恒 noValidate: 校验要么经 useKunZodForm, 要么只在服务端; 不用浏览器的原生约束校验
//   (气泡跟随浏览器语言, 还会与受控组件的 setCustomValidity 互相锁死)
// - 处理函数没接住的异常弹一条固定文案并上报; 业务失败仍由处理函数自己的 kunErrorHandler 负责
//
// 规则本身在 utils/kunSubmitGate.ts 的 runKunSubmit (有单测), 这里只接线

const KunFormStatusContext = createContext({ isPending: false })

// 表单是否在途: 自己那次提交的 Promise 还没结束, 或调用方传入的 isPending 为真
export const useKunFormStatus = () => useContext(KunFormStatusContext)

export type KunFormProps = Omit<
  ComponentPropsWithoutRef<'form'>,
  'onSubmit' | 'action' | 'noValidate' | 'onKeyDownCapture'
> & {
  // 返回 Promise 时, 到它结束为止都算在途 (单飞 + 提交按钮的在途显示); 返回 void 则不占
  onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>
  isPending?: boolean
}

export const KunForm = ({
  onSubmit,
  isPending = false,
  children,
  ...props
}: KunFormProps) => {
  const [gate] = useState(createKunSubmitGate)
  const [submitting, setSubmitting] = useState(false)
  const status = useMemo(
    () => ({ isPending: isPending || submitting }),
    [isPending, submitting]
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    void runKunSubmit(gate, event, {
      isPending,
      onSubmit,
      onPendingChange: setSubmitting,
      onError: (error) => {
        toast.error('提交失败, 请稍后重试')
        // 吞掉之后开发时就看不到了: 照未捕获异常的路径报出去 (控制台、Next 的错误浮层)。
        // browserslist 里最老的 Chrome 93 / Firefox 90 还没有 reportError
        if (typeof reportError === 'function') {
          reportError(error)
        }
      }
    })
  }

  // 输入法确认候选的那一下回车不该走到隐式提交。浏览器一般不会, 这里是兜底。要挂在捕获
  // 阶段: react-aria 的键盘处理器默认 stopPropagation, 冒泡阶段收不到 Input (components/ui/Input) 的按键。
  // 渲染在 portal 里的输入框 (弹窗) 的按键也沿 React 树传上来, 它们不是本表单的字段, 不管
  const handleKeyDownCapture = (event: KeyboardEvent<HTMLFormElement>) => {
    if (
      isKunImeEnter(event) &&
      event.target instanceof HTMLInputElement &&
      event.currentTarget.contains(event.target)
    ) {
      event.preventDefault()
    }
  }

  return (
    <form
      {...props}
      noValidate
      onSubmit={handleSubmit}
      onKeyDownCapture={handleKeyDownCapture}
    >
      <KunFormStatusContext.Provider value={status}>
        {children}
      </KunFormStatusContext.Provider>
    </form>
  )
}

// 表单的提交按钮。固定 type="submit", 类型上不收 onPress: 同一个按钮既是 submit 又挂 onPress
// 时, 点击与回车都会先跑 onPress 再提交, 一次提交有了两个入口, onPress 那个不经表单的单飞与
// 校验 (登录按钮曾这样写)。在途显示取自表单。Omit 会把联合摊平, 丢掉「图标按钮必须带 aria-label」
// 的绑定, 所以再并回 KunIconOnlyName
export type KunSubmitButtonProps = Omit<
  KunButtonProps,
  'type' | 'onPress' | 'isPending'
> &
  KunIconOnlyName

export const KunSubmitButton = (props: KunSubmitButtonProps) => {
  const { isPending } = useKunFormStatus()
  return <KunButton {...props} type="submit" isPending={isPending} />
}
