import { describe, expect, it, vi } from 'vitest'
import { createKunVisualSession } from '../visualSession'

// 假的编辑器: current 是它「当前文档的序列化结果」
const openSession = (source: string, baseline: string) => {
  const host = {
    current: baseline,
    setEditable: vi.fn<(editable: boolean) => void>(),
    onChange: vi.fn<(markdown: string) => void>()
  }
  const session = createKunVisualSession({
    source,
    read: () => host.current,
    setEditable: host.setEditable,
    onChange: host.onChange
  })
  return { host, session }
}

// 写法不同、发布结果相同的一对
const SOURCE = '## 简介\n\n- 角色 A\n- 角色 B'
const BASELINE = '## 简介\n\n* 角色 A\n* 角色 B\n'
const EDITED = '## 简介字\n\n* 角色 A\n* 角色 B\n'

// 发布结果会变的一对: 图片被编辑器吞掉了
const LOSSY_SOURCE = '介绍\n\n![](https://a.example/x.webp)\n\n结尾'
const LOSSY_BASELINE = '介绍\n\n结尾\n'
const LOSSY_EDITED = '介绍字\n\n结尾\n'

describe('发布结果不变的介绍', () => {
  it('基线是编辑器里此刻的文档, 不是原文: 编辑器的写法交来不算改动', () => {
    const { host, session } = openSession(SOURCE, BASELINE)

    session.write(BASELINE)
    session.flush()

    expect(session.verdict).toEqual({ kind: 'equivalent' })
    expect(host.onChange).not.toHaveBeenCalled()
    expect(host.setEditable).not.toHaveBeenCalled()
  })

  it('真实编辑交给表单; 立刻写回读的是编辑器里当前的文档', () => {
    const { host, session } = openSession(SOURCE, BASELINE)

    host.current = EDITED
    session.flush()
    // 防抖里那一份随后才到: 不再写第二次
    session.write(EDITED)

    expect(host.onChange.mock.calls).toEqual([[EDITED]])
  })

  it('撤销回原状, 表单拿回原文字节', () => {
    const { host, session } = openSession(SOURCE, BASELINE)

    session.write(EDITED)
    host.current = BASELINE
    session.flush()

    expect(host.onChange.mock.calls).toEqual([[EDITED], [SOURCE]])
  })
})

describe('发布结果会变的介绍', () => {
  it('一开始就只读, 交来什么都不写', () => {
    const { host, session } = openSession(LOSSY_SOURCE, LOSSY_BASELINE)

    session.write(LOSSY_EDITED)
    host.current = LOSSY_EDITED
    session.flush()

    // 片段取自作者的原文, 不是编辑器写出来的那一份
    expect(session.verdict).toEqual({
      kind: 'lossy',
      excerpts: ['![](https://a.example/x.webp)']
    })
    expect(host.setEditable.mock.calls).toEqual([[false]])
    expect(host.onChange).not.toHaveBeenCalled()
  })

  it('接受只是放开编辑, 没改就不写', () => {
    const { host, session } = openSession(LOSSY_SOURCE, LOSSY_BASELINE)

    session.accept()
    session.flush()

    expect(host.setEditable.mock.calls).toEqual([[false], [true]])
    expect(host.onChange).not.toHaveBeenCalled()
  })

  it('接受之后的编辑才交给表单', () => {
    const { host, session } = openSession(LOSSY_SOURCE, LOSSY_BASELINE)

    session.accept()
    session.write(LOSSY_EDITED)

    expect(host.onChange.mock.calls).toEqual([[LOSSY_EDITED]])
  })
})
