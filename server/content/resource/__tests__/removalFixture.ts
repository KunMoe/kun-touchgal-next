import type { RecordingTransaction } from '~/server/db/__tests__/recordingTransaction'

// 资源删除命令及其入口的测试共用的夹具: 给记录型事务喂「行锁下读到的资源行」

export const resourceLink = (id: number, storage: string) => ({
  id,
  storage,
  content: `c-${id}`,
  password: 'pw',
  code: 'code',
  hash: `h-${id}`,
  s3_key: storage === 's3' ? `k-${id}` : ''
})

export const resourceRow = (
  id: number,
  overrides: Record<string, unknown> = {}
) => ({
  id,
  name: `resource-${id}`,
  user_id: 7,
  patch_id: 10,
  status: 0,
  section: 'patch',
  links: [resourceLink(id * 10, 's3'), resourceLink(id * 10 + 1, 'user')],
  ...overrides
})

export type ResourceRowFixture = ReturnType<typeof resourceRow>

// 资源评论的作者, 与 resourceRow 的缺省上传者 (7) 分开: 通知的收件人两者都要有
export const RESOURCE_COMMENT_AUTHOR = 8

// rows: 锁下读到的资源行 (含链接)。commentedIds: 其中带评论的 (各一条一级评论, id 是资源 id
// 的 100 倍), 评论派生物清理只对它们发语句。补丁的 unique_id 与名字分别是 patch-<id> 与 name-<id>
export const seedResourceRemoval = (
  rec: RecordingTransaction,
  rows: ResourceRowFixture[],
  commentedIds: number[] = []
) => {
  rec.onRaw(/^SELECT id FROM patch_resource .* FOR UPDATE$/, () =>
    rows.map((item) => ({ id: item.id }))
  )
  rec.on(
    'patch_resource.findMany',
    (args: { where: Record<string, unknown> }) => {
      // 带 status 条件的是 recalcPatchType 读公开资源
      if ('status' in args.where) {
        return []
      }
      return rows
    }
  )
  // 按 resource_id 收集评论 id 的是 cleanupResourceCommentNotifications, 按 id 读行反推
  // 收件人的是它调用的 cleanupCommentNotifications
  rec.on(
    'patch_comment.findMany',
    (args: {
      where: { resource_id?: { in: number[] }; id?: { in: number[] } }
    }) =>
      rows
        .filter(
          (item) =>
            commentedIds.includes(item.id) &&
            (args.where.resource_id
              ? args.where.resource_id.in.includes(item.id)
              : args.where.id!.in.includes(item.id * 100))
        )
        .map((item) => ({
          id: item.id * 100,
          user_id: RESOURCE_COMMENT_AUTHOR,
          parent_id: null,
          resource_id: item.id,
          parent: null,
          resource: { user_id: item.user_id },
          patch: { unique_id: `patch-${item.patch_id}` }
        }))
  )
  rec.on('patch.update', (args: { where: { id: number } }) => ({
    unique_id: `patch-${args.where.id}`
  }))
  rec.on('patch.findMany', (args: { where: { id: { in: number[] } } }) =>
    args.where.id.in.map((id) => ({ id, name: `name-${id}` }))
  )
}

// 出箱的原生语句只看前缀, 取锁语句缩成一个词
export const shortResourceLabels = (rec: RecordingTransaction) =>
  rec
    .labels()
    .map((label) =>
      label.includes('FROM "user"')
        ? 'lock user'
        : label.includes('FROM patch_resource') && label.includes('FOR UPDATE')
          ? 'lock resource'
          : label.includes('FROM patch_comment') && label.includes('FOR UPDATE')
            ? 'lock resource comments'
            : label.includes('FROM patch WHERE')
              ? 'lock patch'
              : label.includes('INSERT INTO search_outbox')
                ? 'search_outbox.enqueue'
                : label.includes('INSERT INTO s3_deletion_outbox')
                  ? 's3_deletion_outbox.enqueue'
                  : label
    )

// 最近一次尝试里每次 S3 删除出箱入队的 key 列表 (原生 upsert 的唯一参数)
export const s3EnqueuedKeys = (rec: RecordingTransaction) =>
  (rec.attempts.at(-1)?.statements ?? [])
    .filter((item) => item.label.includes('INSERT INTO s3_deletion_outbox'))
    .map((item) => (item.args as unknown[])[0])
