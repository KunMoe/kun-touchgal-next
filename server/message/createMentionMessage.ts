import { INT4_MAX } from '~/constants/db-limits'
import { kunExcerpt } from '~/server/content/text'

// 数字取自用户写的正文, 可以是任意长度。落在用户 id 取值范围 (1 至 int4 上界) 之外的
// 不可能是真实用户, 在这里丢掉: 带进查询会让它抛错, 同一条评论的回复与资源通知也跟着发不出去
export const extractMentionUserIds = (text: string) => {
  // 编辑器插入的提及链接指向 /user/{id}/comment, 历史内容存在 /resource 变体
  const regex = /\[@[^\]]+\]\(\/user\/(\d+)\/(?:comment|resource)\)/g
  return [...text.matchAll(regex)]
    .map((match) => Number(match[1]))
    .filter((id) => id >= 1 && id <= INT4_MAX)
}

// 提及通知的正文: 评论者、游戏名, 加评论显示文本 (commentText) 的前 50 字
export const buildMentionContent = (
  senderUsername: string,
  patchName: string,
  text: string
) =>
  `${senderUsername} 在「${patchName}」的评论区提到了您\n${kunExcerpt(text, 50)}`
