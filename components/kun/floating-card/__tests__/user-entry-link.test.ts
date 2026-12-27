import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ResourceCard } from '~/components/resource/ResourceCard'
import { MessageCard } from '~/components/message/MessageCard'
import { ConversationCard } from '~/components/message/chat/ConversationCard'
import { openTag } from '~/components/ui/__tests__/markup'
import { toKunIsoDate } from '~/utils/isoDate'
import { KunAvatar } from '../KunAvatar'
import { KunUser } from '../KunUser'
import type { ReactElement } from 'react'

// 用户入口 (头像与用户名) 的两种位置 (UX-5): 独立出现的是真链接; 嵌在整张是链接的卡片里的不能再放
// 一个 <a>, 也不能留下「停得上去、按回车没反应」的停靠点。服务端标记看得出元素与 tabindex,
// 跳转与焦点环在浏览器里核对
vi.mock('~/components/kun/KunRouterProvider', () => ({
  useKunRouter: () => ({ push: vi.fn() })
}))

const render = (element: ReactElement) => renderToStaticMarkup(element)
const links = (html: string) => html.match(/<a [^>]*>/g) ?? []
// 能 Tab 到、又不是链接的元素
const bareStops = (html: string) =>
  (html.match(/<\w+ [^>]*tabindex="0"[^>]*>/g) ?? []).filter(
    (tag) => !tag.startsWith('<a ')
  )

const created = toKunIsoDate(new Date('2026-01-01T00:00:00.000Z'))
const user = { id: 7, name: 'kun', avatar: 'https://example.com/a.avif' }
const userProps = {
  name: user.name,
  avatarProps: { name: user.name, src: user.avatar }
}
const avatarProps = { name: user.name, src: user.avatar }

describe('独立出现的用户入口是真链接', () => {
  it.each([
    ['KunUser', createElement(KunUser, { user, userProps })],
    ['KunAvatar', createElement(KunAvatar, { uid: user.id, avatarProps })]
  ])('%s: 一个指向个人主页的 <a>, 带焦点环', (_, element) => {
    const html = render(element)
    expect(links(html)).toHaveLength(1)
    const link = openTag(html, 'a ')
    expect(link).toContain('href="/user/7/comment"')
    expect(link).toContain('focus-visible:outline-2')
    // Tailwind 的 outline-hidden 把轮廓线型置成 none, 与上面这个类写在一起焦点环就画不出来
    expect(link).not.toContain('outline-hidden')
    expect(bareStops(html)).toEqual([])
  })

  it('只有头像的链接自己带读屏名, 带文字的由内容给出', () => {
    const avatar = render(
      createElement(KunAvatar, { uid: user.id, avatarProps })
    )
    expect(openTag(avatar, 'a ')).toContain('aria-label="kun 的主页"')
    const full = render(createElement(KunUser, { user, userProps }))
    expect(openTag(full, 'a ')).not.toContain('aria-label')
    expect(full).toContain('>kun</span>')
  })
})

describe('嵌在卡片链接里的用户入口', () => {
  it.each([
    [
      'ResourceCard',
      createElement(ResourceCard, {
        resource: {
          id: 1,
          name: '资源',
          section: 'galgame',
          uniqueId: 'abcd1234',
          type: ['pc'],
          language: ['zh-Hans'],
          platform: ['windows'],
          emulatorType: [],
          modelName: '',
          download: 0,
          gameId: 1,
          gameName: 'game',
          created,
          primaryLink: null,
          user: { ...user, role: 1, resourceCount: 1 }
        }
      })
    ],
    [
      'MessageCard',
      createElement(MessageCard, {
        msg: {
          id: 1,
          type: 'like',
          content: '点赞了您的评论',
          status: 0,
          link: '/abcd1234',
          created,
          sender: user
        }
      })
    ],
    [
      'ConversationCard',
      createElement(ConversationCard, {
        conversation: {
          id: 1,
          otherUser: user,
          lastMessage: '',
          lastMessageTime: created,
          unreadCount: 0
        }
      })
    ]
  ])('%s: 整张卡片只有一个链接, 头像不留停靠点', (_, element) => {
    const html = render(element)
    expect(html).toContain('https://example.com/a.avif')
    expect(links(html)).toHaveLength(1)
    expect(links(html)[0]).not.toContain('/user/7/comment')
    expect(bareStops(html)).toEqual([])
  })
})
