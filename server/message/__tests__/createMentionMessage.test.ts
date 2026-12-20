import { describe, expect, it } from 'vitest'

import { extractMentionUserIds } from '~/server/message/createMentionMessage'

describe('extractMentionUserIds', () => {
  it('提取编辑器插入的 /comment 提及链接', () => {
    expect(extractMentionUserIds('召唤 [@kun](/user/3/comment) 看看')).toEqual([
      3
    ])
  })

  it('提取历史内容中的 /resource 提及链接', () => {
    expect(extractMentionUserIds('[@kun](/user/3/resource)')).toEqual([3])
  })

  it('同时提取混合格式的多个提及', () => {
    expect(
      extractMentionUserIds(
        '[@a](/user/1/comment) 和 [@b](/user/2/resource) 以及 [@c](/user/5/comment)'
      )
    ).toEqual([1, 2, 5])
  })

  it('忽略普通链接与非提及内容', () => {
    expect(
      extractMentionUserIds(
        '[@kun](/user/3/setting) [普通链接](/user/3/comment) @裸文本'
      )
    ).toEqual([])
  })

  // 2147483647 是 int4 上界; 400 位的数字串经 Number() 得到 Infinity
  it('丢掉不在用户 id 取值范围内的数字, 保留其余提及', () => {
    expect(
      extractMentionUserIds(
        [
          '[@zero](/user/0/comment)',
          '[@a](/user/5/comment)',
          '[@max](/user/2147483647/comment)',
          '[@over](/user/2147483648/comment)',
          `[@huge](/user/${'9'.repeat(400)}/resource)`,
          '[@b](/user/6/resource)'
        ].join(' ')
      )
    ).toEqual([5, 2147483647, 6])
  })
})
