import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import { KunForm, KunSubmitButton } from '../KunForm'
import type { FormEvent, KeyboardEvent, ReactElement } from 'react'
import type { KunFormProps } from '../KunForm'

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }))

// 提交、单飞与异常兜底的规则在 utils/__tests__/kunSubmitGate.test.ts。这里看两件事:
// 落到 DOM 上的形状, 以及组件有没有把这些规则接对。没有 DOM 测试层, 接线这样取:
// 在一个探针组件的渲染里直接调 KunForm (hook 挂在探针上), 拿它返回的 <form> 元素的 props,
// 再手工喂事件。「跨重渲染仍是同一个守卫」这类要靠重渲染才看得出的, 只有浏览器冒烟能证
const render = (isPending?: boolean) =>
  renderToStaticMarkup(
    createElement(
      KunForm,
      { className: 'w-72', role: 'search', isPending, onSubmit: () => {} },
      createElement(KunSubmitButton, { color: 'primary' }, '提交')
    )
  )

const tagOf = (html: string, name: string) => {
  const start = html.indexOf(`<${name}`)
  return html.slice(start, html.indexOf('>', start) + 1)
}

interface FormElementProps {
  noValidate: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onKeyDownCapture: (event: KeyboardEvent<HTMLFormElement>) => void
  children: ReactElement<{ value: { isPending: boolean } }>
}

const wire = (props: KunFormProps) => {
  let element: ReactElement<FormElementProps> | undefined
  const Probe = () => {
    element = KunForm(props) as ReactElement<FormElementProps>
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return (element as ReactElement<FormElementProps>).props
}

const submitEvent = () => {
  const currentTarget = {}
  return {
    target: currentTarget,
    currentTarget,
    preventDefault: vi.fn()
  } as unknown as FormEvent<HTMLFormElement> & {
    preventDefault: ReturnType<typeof vi.fn>
  }
}

// runKunSubmit 是异步的, 组件里不等它: 让出几轮微任务
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve()
  }
}

describe('KunForm 落到 DOM 上的形状', () => {
  it('渲染原生 form, 恒 noValidate, 透传其余属性', () => {
    const form = tagOf(render(), 'form')

    expect(form).toContain('noValidate=""')
    expect(form).toContain('class="w-72"')
    expect(form).toContain('role="search"')
    expect(form).not.toContain('action')
  })

  it('提交按钮固定 type=submit', () => {
    expect(tagOf(render(), 'button')).toContain('type="submit"')
  })

  it('表单在途时提交按钮进入在途: 仍可聚焦, 不落原生 disabled', () => {
    const idle = tagOf(render(false), 'button')
    const pending = tagOf(render(true), 'button')

    expect(idle).not.toContain('aria-busy')
    expect(pending).toContain('aria-busy="true"')
    expect(pending).toContain('aria-disabled="true"')
    expect(pending).not.toMatch(/\sdisabled=""/)
  })

  it('表单之外的提交按钮不在途', () => {
    const html = renderToStaticMarkup(
      createElement(KunSubmitButton, null, '提交')
    )

    expect(tagOf(html, 'button')).toContain('type="submit"')
    expect(html).not.toContain('aria-busy')
  })
})

describe('KunForm 的接线', () => {
  const report = vi.fn()

  beforeEach(() => {
    vi.mocked(toast.error).mockReset()
    report.mockReset()
    vi.stubGlobal('reportError', report)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('submit 交给处理函数并 preventDefault', async () => {
    const onSubmit = vi.fn()
    const event = submitEvent()

    wire({ onSubmit }).onSubmit(event)
    await settle()

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith(event)
  })

  it('调用方说在途时, 提交被丢弃', async () => {
    const onSubmit = vi.fn()
    const props = wire({ onSubmit, isPending: true })
    const event = submitEvent()

    props.onSubmit(event)
    await settle()

    expect(props.children.props.value).toEqual({ isPending: true })
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('上一次还没结束时再提交: 处理函数只跑一次', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve))
    )
    const props = wire({ onSubmit })

    props.onSubmit(submitEvent())
    props.onSubmit(submitEvent())
    await settle()
    expect(onSubmit).toHaveBeenCalledTimes(1)

    finish()
    await settle()
    props.onSubmit(submitEvent())
    await settle()
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it('处理函数没接住的异常: 弹固定文案并上报, 之后还能再提交', async () => {
    const error = new Error('boom')
    const onSubmit = vi.fn(() => Promise.reject(error))
    const props = wire({ onSubmit })

    props.onSubmit(submitEvent())
    await settle()

    expect(toast.error).toHaveBeenCalledWith('提交失败, 请稍后重试')
    expect(report).toHaveBeenCalledWith(error)

    props.onSubmit(submitEvent())
    await settle()
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it('没有 reportError 的老浏览器: 照样弹文案, 不另抛错', async () => {
    vi.stubGlobal('reportError', undefined)
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      wire({ onSubmit: () => Promise.reject(new Error('boom')) }).onSubmit(
        submitEvent()
      )
      await settle()
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(toast.error).toHaveBeenCalledWith('提交失败, 请稍后重试')
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  describe('输入法确认回车的兜底 (捕获阶段)', () => {
    class FakeInput {}
    class FakeTextarea {}

    beforeEach(() => {
      vi.stubGlobal('HTMLInputElement', FakeInput)
    })

    const keyEvent = (
      overrides: Partial<{
        key: string
        keyCode: number
        isComposing: boolean
        target: object
        inside: boolean
      }> = {}
    ) => {
      const {
        key = 'Enter',
        keyCode = 229,
        isComposing = false,
        target = new FakeInput(),
        inside = true
      } = overrides
      return {
        key,
        keyCode,
        nativeEvent: { isComposing },
        target,
        currentTarget: { contains: () => inside },
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent<HTMLFormElement> & {
        preventDefault: ReturnType<typeof vi.fn>
      }
    }
    const prevented = (event: ReturnType<typeof keyEvent>) => {
      wire({ onSubmit: () => {} }).onKeyDownCapture(event)
      return event.preventDefault.mock.calls.length
    }

    it('本表单输入框上的确认回车被拦下 (只剩 229 的与 isComposing 的)', () => {
      expect(prevented(keyEvent())).toBe(1)
      expect(prevented(keyEvent({ keyCode: 13, isComposing: true }))).toBe(1)
    })

    it('普通回车不拦: 那是隐式提交', () => {
      expect(prevented(keyEvent({ keyCode: 13 }))).toBe(0)
    })

    it('229 但不是回车 (安卓虚拟键盘的普通按键) 不拦', () => {
      expect(prevented(keyEvent({ key: 'Unidentified' }))).toBe(0)
    })

    it('从 portal 沿 React 树传上来的输入框按键不拦', () => {
      expect(prevented(keyEvent({ inside: false }))).toBe(0)
    })

    it('textarea 不拦: 那里的回车本来就不提交', () => {
      expect(prevented(keyEvent({ target: new FakeTextarea() }))).toBe(0)
    })
  })
})
