import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import toast from 'react-hot-toast'
import {
  findKunFieldError,
  firstKunUnboundError,
  flattenKunFieldErrors
} from '~/utils/kunFormErrors'
import type * as z from 'zod'
import type { FormEvent } from 'react'
import type {
  FieldErrors,
  FieldPath,
  FieldValues,
  UseFormProps,
  UseFormReturn
} from 'react-hook-form'

// 带客户端 zod 校验的表单 (T63)。resolver 与 handleSubmit 只能从这里一起产生 (lint 的
// kun/inv-form-03 执法): resolver 只在 handleSubmit / trigger 时运行, 以前有三个表单挂着
// resolver 却从不调用它们, 「挂空」和「在跑」从外面看一模一样。
//
// 用之前要满足两条:
// - schema 是表单自己的投影, 不是整份请求体 schema。请求体里有表单不管的字段 (验证码弹窗
//   之后才注入的 captcha、不归 react-hook-form 管的字段), 拿它校验, 填得再对也过不去。
//   用 forgotPasswordRequestSchema.pick({ email: true }) 这样的写法; 带 refine 的对象
//   schema 不能 pick / omit (zod 会抛错), 那样的表单不进这个 hook, 走只在服务端校验的 KunForm
// - inline 列出界面上有错误出口的字段, 出口用 errorOf(字段) 接到输入框上。校验没过而错误
//   落在 inline 之外时, 第一条用 toast 弹出来: 错误没有出口、按钮像是坏了的情况在这里出不来
//
// 提交用 <KunForm onSubmit={submit(处理函数)}>, 处理函数拿到的是 schema 解析后的值。
// 不想要客户端校验的表单直接用 KunForm, 不要引这个文件 (会把 zod 带进包里)

export interface KunZodFormOptions<
  TIn extends FieldValues,
  TOut,
  TInline extends FieldPath<TIn>
> extends Omit<UseFormProps<TIn, unknown, TOut>, 'resolver'> {
  inline: readonly TInline[]
}

export interface KunZodForm<
  TIn extends FieldValues,
  TOut,
  TInline extends FieldPath<TIn>
> {
  form: Omit<UseFormReturn<TIn, unknown, TOut>, 'handleSubmit'>
  submit: (
    onValid: (values: TOut) => void | Promise<void>
  ) => (event: FormEvent<HTMLFormElement>) => Promise<void>
  errorOf: (name: TInline) => { isInvalid: boolean; errorMessage?: string }
}

export const useKunZodForm = <
  TIn extends FieldValues,
  TOut,
  const TInline extends FieldPath<TIn>
>(
  schema: z.ZodType<TOut, TIn>,
  { inline, ...props }: KunZodFormOptions<TIn, TOut, TInline>
): KunZodForm<TIn, TOut, TInline> => {
  const form = useForm<TIn, unknown, TOut>({
    ...props,
    resolver: zodResolver(schema)
  })
  // 渲染期读 formState.errors 才会订阅它的变化
  const leaves = flattenKunFieldErrors(form.formState.errors)

  const reportUnbound = (errors: FieldErrors<TIn>) => {
    const unbound = firstKunUnboundError(flattenKunFieldErrors(errors), inline)
    if (unbound) {
      toast.error(unbound.message)
    }
  }

  return {
    form,
    submit: (onValid) => (event) =>
      form.handleSubmit(onValid, reportUnbound)(event),
    errorOf: (name) => {
      const leaf = findKunFieldError(leaves, name)
      return leaf
        ? { isInvalid: true, errorMessage: leaf.message }
        : { isInvalid: false }
    }
  }
}
