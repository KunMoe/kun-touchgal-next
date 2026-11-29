import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import type { Toast } from 'react-hot-toast'

const { announce } = vi.hoisted(() => ({ announce: vi.fn() }))
vi.mock('@react-aria/live-announcer', () => ({ announce }))

import {
  kunAnnounce,
  kunToastCustom,
  resolveKunToastAnnouncement,
  takeKunToastAnnouncements
} from '../announcement'

// 与 react-hot-toast 的 createToast 产出同形, 只覆盖测试关心的字段
const makeToast = (patch: Partial<Toast>): Toast => ({
  id: 't1',
  type: 'blank',
  message: '',
  createdAt: 1,
  visible: true,
  dismissed: false,
  pauseDuration: 0,
  ariaProps: { role: 'status', 'aria-live': 'polite' },
  ...patch
})

afterEach(() => {
  toast.remove()
  vi.resetAllMocks()
})

describe('resolveKunToastAnnouncement', () => {
  it('字符串消息原样播报, 默认 polite', () => {
    expect(
      resolveKunToastAnnouncement(
        makeToast({ type: 'error', message: '评论内容不可为空' })
      )
    ).toEqual({ message: '评论内容不可为空', politeness: 'polite' })
  })

  it('渲染函数返回字符串时取它的结果', () => {
    expect(
      resolveKunToastAnnouncement(
        makeToast({ message: (t) => `第 ${t.id} 条` })
      )
    ).toEqual({ message: '第 t1 条', politeness: 'polite' })
  })

  it('元素消息与空白消息不播报', () => {
    expect(
      resolveKunToastAnnouncement(
        makeToast({ message: createElement('span', null, 'x') })
      )
    ).toBeNull()
    expect(resolveKunToastAnnouncement(makeToast({ message: '  ' }))).toBeNull()
  })

  it('调用方经 ariaProps 指定的 aria-live 照旧生效', () => {
    expect(
      resolveKunToastAnnouncement(
        makeToast({
          message: '登录已过期',
          ariaProps: { role: 'alert', 'aria-live': 'assertive' }
        })
      )
    ).toEqual({ message: '登录已过期', politeness: 'assertive' })
    expect(
      resolveKunToastAnnouncement(
        makeToast({
          message: '不念',
          ariaProps: { role: 'status', 'aria-live': 'off' }
        })
      )
    ).toBeNull()
  })

  it('custom 类型只播报经 kunToastCustom 登记的文案', () => {
    const render = () => createElement('div')
    const id = kunToastCustom(render, {
      announce: '签到成功! 您今天获得了 3 萌萌点'
    })

    expect(
      resolveKunToastAnnouncement(
        makeToast({ id, type: 'custom', message: render })
      )
    ).toEqual({
      message: '签到成功! 您今天获得了 3 萌萌点',
      politeness: 'polite'
    })
    expect(
      resolveKunToastAnnouncement(
        makeToast({ id: 'unregistered', type: 'custom', message: render })
      )
    ).toBeNull()
  })
})

describe('kunToastCustom', () => {
  it('登记文案后交给 toast.custom, 透传选项, 带上自己生成的 id', () => {
    const custom = vi.spyOn(toast, 'custom')
    const render = () => createElement('div')

    const first = kunToastCustom(render, {
      announce: 'a',
      position: 'bottom-center',
      duration: 5000
    })
    const second = kunToastCustom(render, { announce: 'b' })

    expect(first).not.toBe(second)
    expect(custom).toHaveBeenNthCalledWith(1, render, {
      id: first,
      position: 'bottom-center',
      duration: 5000
    })
    expect(custom.mock.calls[0][1]).not.toHaveProperty('announce')
    custom.mockRestore()
  })

  it('调用方给了 id 就用它', () => {
    expect(
      kunToastCustom(() => createElement('div'), { announce: 'a', id: 'fixed' })
    ).toBe('fixed')
  })
})

describe('takeKunToastAnnouncements', () => {
  it('新出现的 toast 播报一次, 量高度、暂停、关闭这些更新不重播', () => {
    const announced = new Map<string, number>()
    const shown = makeToast({ message: '保存成功' })

    expect(takeKunToastAnnouncements([shown], announced)).toEqual([
      { message: '保存成功', politeness: 'polite' }
    ])
    expect(
      takeKunToastAnnouncements([{ ...shown, height: 52 }], announced)
    ).toEqual([])
    expect(
      takeKunToastAnnouncements([{ ...shown, pauseDuration: 300 }], announced)
    ).toEqual([])
    expect(
      takeKunToastAnnouncements(
        [{ ...shown, visible: false, dismissed: true }],
        announced
      )
    ).toEqual([])
  })

  it('同一个 id 再调用一次 (loading 换成 success) 播报新文案', () => {
    const announced = new Map<string, number>()
    takeKunToastAnnouncements(
      [makeToast({ type: 'loading', message: '上传中', createdAt: 1 })],
      announced
    )

    expect(
      takeKunToastAnnouncements(
        [makeToast({ type: 'success', message: '上传完成', createdAt: 2 })],
        announced
      )
    ).toEqual([{ message: '上传完成', politeness: 'polite' }])
  })

  it('固定 id 的同一条文案再报一次也播报', () => {
    const announced = new Map<string, number>()
    takeKunToastAnnouncements(
      [makeToast({ message: '重复', createdAt: 1 })],
      announced
    )

    expect(
      takeKunToastAnnouncements(
        [makeToast({ message: '重复', createdAt: 5 })],
        announced
      )
    ).toHaveLength(1)
  })

  it('一次快照里的多条按调用先后播报 (store 里新的排在前面); 已不可见的不播', () => {
    expect(
      takeKunToastAnnouncements(
        [
          makeToast({ id: 'b', message: '第二条' }),
          makeToast({ id: 'c', message: '已关', visible: false }),
          makeToast({ id: 'a', message: '第一条' })
        ],
        new Map()
      ).map((item) => item.message)
    ).toEqual(['第一条', '第二条'])
  })

  it('custom 的文案播报时取走; 离开 store 的 id 从记录里删掉', () => {
    const render = () => createElement('div')
    const id = kunToastCustom(render, { announce: '签到成功' })
    const custom = makeToast({ id, type: 'custom', message: render })
    const announced = new Map<string, number>()

    expect(takeKunToastAnnouncements([custom], announced)).toHaveLength(1)
    expect(resolveKunToastAnnouncement(custom)).toBeNull()
    expect(takeKunToastAnnouncements([], announced)).toEqual([])
    expect(announced.size).toBe(0)
  })

  it('复用同一个 id 再登记的 custom, 不会被上一份快照的清理删掉文案', () => {
    const render = () => createElement('div')
    const announced = new Map<string, number>()
    kunToastCustom(render, { announce: '第一次', id: 'fixed' })
    takeKunToastAnnouncements(
      [
        makeToast({
          id: 'fixed',
          type: 'custom',
          message: render,
          createdAt: 1
        })
      ],
      announced
    )
    kunToastCustom(render, { announce: '第二次', id: 'fixed' })

    // 这份快照是它离开 store 的那一次, 晚于第二次登记才被处理
    takeKunToastAnnouncements([], announced)

    expect(
      takeKunToastAnnouncements(
        [
          makeToast({
            id: 'fixed',
            type: 'custom',
            message: render,
            createdAt: 2
          })
        ],
        announced
      )
    ).toEqual([{ message: '第二次', politeness: 'polite' }])
  })

  it('还没进快照的 custom 不会被别的快照清掉文案', () => {
    const render = () => createElement('div')
    const announced = new Map<string, number>()
    takeKunToastAnnouncements(
      [makeToast({ id: 'old', message: '旧' })],
      announced
    )
    const id = kunToastCustom(render, { announce: '签到成功' })

    // 这次快照还是登记之前的状态: 旧条目离开, 新的 custom 尚未出现
    takeKunToastAnnouncements([], announced)

    expect(
      takeKunToastAnnouncements(
        [makeToast({ id, type: 'custom', message: render })],
        announced
      )
    ).toEqual([{ message: '签到成功', politeness: 'polite' }])
  })
})

describe('kunAnnounce', () => {
  it('经 live-announcer 播报, 默认 polite', () => {
    kunAnnounce('重置密码请求已提交')
    kunAnnounce('出错了', 'assertive')

    expect(announce).toHaveBeenNthCalledWith(1, '重置密码请求已提交', 'polite')
    expect(announce).toHaveBeenNthCalledWith(2, '出错了', 'assertive')
  })
})
