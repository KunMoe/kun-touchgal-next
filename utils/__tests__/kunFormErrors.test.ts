import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { describe, expect, it } from 'vitest'
import { loginSchema } from '~/validations/auth'
import { updateTagSchema } from '~/validations/tag'
import {
  findKunFieldError,
  firstKunUnboundError,
  flattenKunFieldErrors
} from '../kunFormErrors'

// 错误对象取 zodResolver 的真实产物: 这个模块要认的就是它给出的形状
const errorsOf = async (schema: z.ZodType, values: unknown) => {
  const resolve = zodResolver(schema as never) as unknown as (
    values: unknown,
    context: unknown,
    options: { fields: object; shouldUseNativeValidation: boolean }
  ) => Promise<{ errors: unknown }>
  const result = await resolve(values, undefined, {
    fields: {},
    shouldUseNativeValidation: false
  })
  return result.errors
}

describe('flattenKunFieldErrors', () => {
  it('没有错误时为空', () => {
    expect(flattenKunFieldErrors({})).toEqual([])
    expect(flattenKunFieldErrors(undefined)).toEqual([])
  })

  it('请求体 schema 里表单不管的字段: 用户填对了, captcha 仍报错', async () => {
    const errors = await errorsOf(loginSchema, {
      name: 'kun',
      password: 'abc123456'
    })

    expect(flattenKunFieldErrors(errors).map((leaf) => leaf.path)).toEqual([
      'captcha'
    ])
  })

  it('数组元素的错误落在 <字段>.<下标>', async () => {
    const errors = await errorsOf(updateTagSchema, {
      tagId: 1,
      name: 'kun',
      introduction: '',
      alias: ['ok', 'x'.repeat(18)]
    })

    expect(flattenKunFieldErrors(errors)).toEqual([
      { path: 'alias.1', message: '单个标签的别名最大 17 个字符' }
    ])
  })

  it('superRefine 报在别的路径上', async () => {
    const schema = z
      .object({ links: z.array(z.object({ url: z.string() })) })
      .superRefine((_, ctx) => {
        ctx.addIssue({
          code: 'custom',
          path: ['links', 0, 'hash'],
          message: '请先上传文件'
        })
      })
    const errors = await errorsOf(schema, { links: [{ url: 'https://a' }] })

    expect(flattenKunFieldErrors(errors)).toEqual([
      { path: 'links.0.hash', message: '请先上传文件' }
    ])
  })

  it('名叫 type 的字段不被当成叶子的 type', () => {
    const errors = {
      type: { type: 'too_small', message: '请选择类型', ref: undefined },
      note: { type: 'too_big', message: '备注过长' }
    }

    expect(flattenKunFieldErrors(errors)).toEqual([
      { path: 'type', message: '请选择类型' },
      { path: 'note', message: '备注过长' }
    ])
  })

  it('数组自身的错误在 root 下, 路径按字段本身算; 带空洞的数组照常走', () => {
    const items: unknown[] = []
    items[2] = { url: { type: 'custom', message: '链接无效' } }
    const errors = {
      links: Object.assign(items, {
        root: { type: 'too_small', message: '至少一条链接' }
      })
    }

    expect(flattenKunFieldErrors(errors)).toEqual([
      { path: 'links.2.url', message: '链接无效' },
      { path: 'links', message: '至少一条链接' }
    ])
  })

  it('不往 ref 里走 (DOM 元素互相引用)', () => {
    const element: Record<string, unknown> = { tagName: 'INPUT' }
    element.self = element
    const errors = { name: { type: 'custom', message: '不合法', ref: element } }

    expect(flattenKunFieldErrors(errors)).toEqual([
      { path: 'name', message: '不合法' }
    ])
  })

  it('setError 写进来的叶子没有 type, 照样认 (ref 是 Controller 给的句柄对象)', () => {
    const errors = {
      email: {
        message: '该邮箱已被占用',
        ref: { focus: () => {}, select: () => {}, reportValidity: () => true }
      }
    }

    expect(flattenKunFieldErrors(errors)).toEqual([
      { path: 'email', message: '该邮箱已被占用' }
    ])
  })

  it('认不出的叶子只剩 ref 时不进 DOM 元素: input.type 不会被当成一条错误', () => {
    class FakeInput {
      type = 'text'
      name = 'email'
    }

    expect(flattenKunFieldErrors({ email: { ref: new FakeInput() } })).toEqual(
      []
    )
  })

  it('message 是空串的错误也用兜底文案', () => {
    expect(
      flattenKunFieldErrors({ name: { type: 'custom', message: '' } })
    ).toEqual([{ path: 'name', message: '请检查填写的内容' }])
  })

  it('没有 message 的错误也不丢, 用兜底文案', () => {
    expect(flattenKunFieldErrors({ name: { type: 'custom' } })).toEqual([
      { path: 'name', message: '请检查填写的内容' }
    ])
  })
})

describe('错误出口', () => {
  const leaves = [
    { path: 'name', message: '用户名不合法' },
    { path: 'alias.1', message: '别名过长' },
    { path: 'captcha', message: '非法的人机验证码格式' }
  ]

  it('字段的出口显示自己或下面的第一条', () => {
    expect(findKunFieldError(leaves, 'name')?.message).toBe('用户名不合法')
    expect(findKunFieldError(leaves, 'alias')?.message).toBe('别名过长')
    expect(findKunFieldError(leaves, 'alias.1')?.message).toBe('别名过长')
    expect(findKunFieldError(leaves, 'password')).toBeUndefined()
  })

  it('路径按段比, 不按字符串前缀: aliasExtra 不归 alias 管', () => {
    const similar = [{ path: 'aliasExtra', message: 'x' }]

    expect(findKunFieldError(similar, 'alias')).toBeUndefined()
    expect(firstKunUnboundError(similar, ['alias'])?.path).toBe('aliasExtra')
  })

  it('第一条没有出口的: 自身或祖先在 inline 里的都算有出口', () => {
    expect(firstKunUnboundError(leaves, ['name', 'alias'])?.path).toBe(
      'captcha'
    )
    expect(firstKunUnboundError(leaves, ['name'])?.path).toBe('alias.1')
    expect(
      firstKunUnboundError(leaves, ['name', 'alias', 'captcha'])
    ).toBeUndefined()
  })

  it('只登记了元素的出口时, 数组自身的错误没有出口', () => {
    const arrayLevel = [{ path: 'links', message: '至少一条链接' }]

    expect(firstKunUnboundError(arrayLevel, ['links.0.url'])?.path).toBe(
      'links'
    )
  })
})
