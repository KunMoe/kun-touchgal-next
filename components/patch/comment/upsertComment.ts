import type { PatchComment } from '~/types/api/patch'

// 把发布 / 编辑接口返回的评论整条写进评论树 (与 removeComment 对称)。响应与评论分页同形:
// parentId 是所在根评论的 id, 根评论自己为 null (见 app/api/patch/comment/_dto.ts)。
// 根评论按 id 替换并保留本地已有的回复 (响应里的 reply 恒为空), 没有就插到最前;
// 回复按 id 在所在根评论的 reply 里替换, 没有就追加到末尾; 所在根评论不在这一页时原样返回
export const upsertComment = (
  prev: PatchComment[],
  next: PatchComment
): PatchComment[] => {
  if (next.parentId === null) {
    if (!prev.some((comment) => comment.id === next.id)) {
      return [next, ...prev]
    }
    return prev.map((comment) =>
      comment.id === next.id ? { ...next, reply: comment.reply } : comment
    )
  }

  const rootId = next.parentId
  if (!prev.some((comment) => comment.id === rootId)) {
    return prev
  }
  return prev.map((comment) => {
    if (comment.id !== rootId) {
      return comment
    }
    const exists = comment.reply.some((reply) => reply.id === next.id)
    return {
      ...comment,
      reply: exists
        ? comment.reply.map((reply) => (reply.id === next.id ? next : reply))
        : [...comment.reply, next]
    }
  })
}
