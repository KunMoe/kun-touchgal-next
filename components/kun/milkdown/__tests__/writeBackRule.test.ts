import { describe, expect, it } from 'vitest'
import { decideKunWriteBack } from '../writeBackRule'
import type { KunWriteBackState } from '../writeBackRule'

// 原文用 `- ` 写列表、结尾没有换行; 编辑器零输入时把它序列化成 `* ` 加换行
const SOURCE = '## 简介\n\n- 角色 A\n- 角色 B'
const BASELINE = '## 简介\n\n* 角色 A\n* 角色 B\n'
const EDITED = '## 简介字\n\n* 角色 A\n* 角色 B\n'

const session = (): KunWriteBackState => ({
  source: SOURCE,
  baseline: BASELINE,
  lastWritten: SOURCE
})

describe('decideKunWriteBack', () => {
  it('插件自发的事务 (序列化结果等于基线) 不写回', () => {
    expect(decideKunWriteBack(session(), BASELINE, true)).toBeNull()
  })

  it('真实编辑写回序列化结果', () => {
    expect(decideKunWriteBack(session(), EDITED, true)).toBe(EDITED)
  })

  it('撤销回原状时写回原文字节, 不是编辑器的写法', () => {
    const state = session()
    decideKunWriteBack(state, EDITED, true)

    expect(decideKunWriteBack(state, BASELINE, true)).toBe(SOURCE)
    // 原文已经交出去了, 再来一份同样的不重复写
    expect(decideKunWriteBack(state, BASELINE, true)).toBeNull()
  })

  it('同一份文档重复调用只写一次', () => {
    const state = session()

    expect(decideKunWriteBack(state, EDITED, true)).toBe(EDITED)
    expect(decideKunWriteBack(state, EDITED, true)).toBeNull()
  })

  it('不许写的会话什么都不写, 放开之后才写', () => {
    const state = session()

    expect(decideKunWriteBack(state, EDITED, false)).toBeNull()
    expect(decideKunWriteBack(state, EDITED, true)).toBe(EDITED)
  })
})
