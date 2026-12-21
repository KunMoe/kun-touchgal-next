// 评论区一页的根评论条数 (作品页与资源详情页共用)。界面只发这个值, 只有它进共享缓存
// (server/patch/comment/cache.ts): 界面改用别的条数要连这里一起改, 否则评论分页一律回源
export const PATCH_COMMENT_PAGE_SIZE = 30
