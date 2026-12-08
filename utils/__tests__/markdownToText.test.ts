import { describe, expect, it } from 'vitest'
import { markdownToText } from '~/utils/markdownToText'

describe('markdownToText', () => {
  it('去掉标题与列表标记, 连续空行折成一个换行', () => {
    expect(markdownToText('# 标题\n\n\n  - 第一项\n\t2. 第二项\n\n正文')).toBe(
      '标题\n第一项\n第二项\n正文'
    )
  })

  // 行首空白写成 \s* 时会跨行吞换行, 每个行首都向后扫完整段空行, 连续换行上是平方级
  // (F01-01: 40000 个换行约 1.8 秒)。行首只认空格与制表符, 耗时与长度成正比
  it('一长串空行不触发回溯', () => {
    const markdown = `${'\n'.repeat(40000)}x`

    const started = performance.now()
    expect(markdownToText(markdown)).toBe('x')
    expect(performance.now() - started).toBeLessThan(100)
  })
})
