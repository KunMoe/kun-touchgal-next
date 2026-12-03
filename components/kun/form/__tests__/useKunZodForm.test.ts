import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import { loginSchema } from '~/validations/auth'
import { createTagSchema } from '~/validations/tag'
import { useKunZodForm } from '../useKunZodForm'
import type { FormEvent } from 'react'
import type { KunZodForm } from '../useKunZodForm'

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }))

// 没有 DOM 测试层: 渲染一次把 hook 的返回值取出来, 之后直接调提交处理函数。
// react-hook-form 的校验与 handleSubmit 不依赖挂载
const capture = <T>(useHook: () => T): T => {
  let captured: T | undefined
  const Probe = () => {
    captured = useHook()
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return captured as T
}

const submitEvent = () =>
  ({
    preventDefault: vi.fn(),
    persist: vi.fn()
  }) as unknown as FormEvent<HTMLFormElement>

const run = async (form: Pick<KunZodForm<any, any, any>, 'submit'>) => {
  const onValid = vi.fn()
  await form.submit(onValid)(submitEvent())
  return onValid
}

beforeEach(() => {
  vi.mocked(toast.error).mockReset()
})

describe('useKunZodForm', () => {
  const loginFormSchema = loginSchema.omit({ captcha: true })
  const login = (values: { name: string; password: string }) =>
    capture(() =>
      useKunZodForm(loginFormSchema, {
        inline: ['name', 'password'],
        defaultValues: values
      })
    )

  it('校验通过: 处理函数拿到解析后的值 (已 trim)', async () => {
    const onValid = await run(login({ name: ' kun ', password: 'abc123456' }))

    expect(onValid).toHaveBeenCalledTimes(1)
    expect(onValid.mock.calls[0][0]).toEqual({
      name: 'kun',
      password: 'abc123456'
    })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('校验不过且错误都有出口: 不调处理函数, 也不弹 toast', async () => {
    const form = login({ name: '', password: '' })
    const onValid = await run(form)

    expect(onValid).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    // 渲染时取到的 formState 是那一刻的快照, 这里没有重渲染: 经 getFieldState 读当前值
    expect(form.form.getFieldState('name').invalid).toBe(true)
    expect(form.form.getFieldState('password').invalid).toBe(true)
  })

  it('拿整份请求体 schema 来校验: 填对了也过不去, 但错误会被弹出来而不是静默', async () => {
    const form = capture(() =>
      useKunZodForm(loginSchema, {
        inline: ['name', 'password'],
        defaultValues: { name: 'kun', password: 'abc123456', captcha: '' }
      })
    )
    const onValid = await run(form)

    expect(onValid).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('非法的人机验证码格式')
  })

  it('数组元素的错误: 字段登记了出口就不弹, 没登记就弹', async () => {
    const values = { name: 'kun', introduction: '', alias: ['x'.repeat(18)] }
    const bound = capture(() =>
      useKunZodForm(createTagSchema, {
        inline: ['name', 'alias'],
        defaultValues: values
      })
    )
    const unbound = capture(() =>
      useKunZodForm(createTagSchema, {
        inline: ['name'],
        defaultValues: values
      })
    )

    expect(await run(bound)).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()

    expect(await run(unbound)).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('单个标签的别名最大 17 个字符')
  })

  it('处理函数抛的错原样抛给调用方 (KunForm 兜底)', async () => {
    const form = login({ name: 'kun', password: 'abc123456' })
    const error = new Error('boom')

    await expect(
      form.submit(() => Promise.reject(error))(submitEvent())
    ).rejects.toBe(error)
  })

  it('errorOf 在没有错误时给出不带文案的结果', () => {
    const form = login({ name: 'kun', password: 'abc123456' })

    expect(form.errorOf('name')).toEqual({ isInvalid: false })
  })
})
