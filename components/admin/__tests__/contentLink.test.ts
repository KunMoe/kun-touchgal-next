import { describe, expect, it } from 'vitest'
import {
  buildAdminCommentLink,
  buildAdminRatingLink,
  buildAdminResourceLink
} from '~/components/admin/contentLink'
import {
  COMMENT_STATUS,
  RATING_STATUS,
  RESOURCE_STATUS
} from '~/constants/contentStatus'

const uniqueId = 'abcd1234'

describe('buildAdminCommentLink', () => {
  const comment = {
    id: 5,
    uniqueId,
    status: COMMENT_STATUS.public,
    resource: null
  }
  const resource = { id: 12, status: RESOURCE_STATUS.public }

  it('作品评论直达讨论版里的那一条', () => {
    expect(buildAdminCommentLink(comment)).toBe(
      '/abcd1234?tab=comments&commentId=5'
    )
  })

  it('资源评论直达资源详情页里的那一条', () => {
    expect(buildAdminCommentLink({ ...comment, resource })).toBe(
      '/abcd1234/resource/12?commentId=5'
    )
  })

  it('待审的评论管理员看得到, 照常直达', () => {
    expect(
      buildAdminCommentLink({ ...comment, status: COMMENT_STATUS.pending })
    ).toBe('/abcd1234?tab=comments&commentId=5')
  })

  it('隐藏的评论退回作品页', () => {
    expect(
      buildAdminCommentLink({
        ...comment,
        status: COMMENT_STATUS.hidden,
        resource
      })
    ).toBe('/abcd1234')
  })

  it('所属资源隐藏时退回作品页: 资源详情页是 404', () => {
    expect(
      buildAdminCommentLink({
        ...comment,
        resource: { ...resource, status: RESOURCE_STATUS.hidden }
      })
    ).toBe('/abcd1234')
  })
})

describe('buildAdminRatingLink', () => {
  it.each([
    [RATING_STATUS.public, '/abcd1234?tab=rating&ratingId=7'],
    [RATING_STATUS.pending, '/abcd1234?tab=rating&ratingId=7'],
    [RATING_STATUS.hidden, '/abcd1234']
  ])('状态 %i 指向 %s', (status, link) => {
    expect(buildAdminRatingLink({ id: 7, uniqueId, status })).toBe(link)
  })
})

describe('buildAdminResourceLink', () => {
  it.each([
    [RESOURCE_STATUS.public, '/abcd1234/resource/12'],
    [RESOURCE_STATUS.awaitingApproval, '/abcd1234/resource/12'],
    [RESOURCE_STATUS.pending, '/abcd1234/resource/12'],
    [RESOURCE_STATUS.hidden, null]
  ])('状态 %i 指向 %s', (status, link) => {
    expect(buildAdminResourceLink({ id: 12, uniqueId, status })).toBe(link)
  })
})
