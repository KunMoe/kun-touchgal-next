// 屏蔽标签时, 标签下的游戏达到这个数就先弹二次确认 (components/tag/BlockTagDialog.tsx)。有用户误屏蔽了
// 「ADV」「PC」这类大标签, 之后搜不到游戏来反馈。取 500 时约 1.3 万个标签里有 138 个要确认 (2026-12)
export const BLOCK_TAG_CONFIRM_MIN_COUNT = 500
