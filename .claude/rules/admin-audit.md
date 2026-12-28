---
paths:
  - 'server/audit/**'
  - 'app/api/admin/**'
  - 'server/admin/**'
  - 'app/api/game/route.ts'
  - 'app/api/edit/route.ts'
  - 'server/game/delete.ts'
  - 'server/account/deleteAccount.ts'
  - 'server/mail/campaign.ts'
  - 'app/api/__tests__/routeManifest.test.ts'
  - 'components/admin/user/**'
  - 'validations/admin.ts'
---

# 管理审计与后台改用户

## 写一条管理审计

- `admin_log` 表只由 `server/audit/adminAudit.ts` 写，别处不调它的写方法、不经 user 的关系嵌套写、不在原生 SQL 里写（`kun/inv-audit-01`）。
- 写法是 `await recordAdminAudit(db, actor, { action, summary })`。`action` 先在 `ADMIN_AUDIT_ACTIONS` 登记，日志页的类型标签（`type` 列）由它查表得出。
- `actor` 是路由原样下传的 `KunActor`，不为拼文案重查 user。名称快照 `actor_name` 取自它，账号删除后日志页靠快照认人。
- `summary` 只写 id、操作者与变更摘要，由入口截到列宽以内，调用点不必自己截。不序列化整行（现存几处整行文案是裁定保留的存量，不要照抄）。凭据类的值（OIDC 的 `client_secret`、令牌、密码）不进日志；需要快照的入口自己写字段白名单，参考 `app/api/admin/oidc/service.ts` 的 `auditView`。
- `db` 传什么决定日志与业务是否同生共死，类型不替你保证，由调用点负责：
  - handler 自己开了事务：传事务客户端。
  - 效果在库外（Redis 里的开关），或业务已由别的服务提交：在效果之后传顶层 `prisma`，失败照常抛出。
- 不吞它的失败：直接 `await`，不挂 `.catch`、不写 `void`、不放进 `ctx.afterCommit` / `onRollback` / `after()`。包一层 `try / catch` 再吞 lint 看不见，同样不许。唯一的行内豁免是批量审核：裁决已逐条提交，回 500 会让管理员把整批重做一遍。
- 没有会话的写者（cron 给群发任务收尾）用 `recordSystemAudit(db, ownerUid, entry)`，只许用 `routeManifest.test.ts` 的 `SYSTEM_AUDIT_ACTIONS` 里登记的动作，不记名称快照。
- 操作者的 user 行在会话解析之后被删掉时，插入撞外键，同事务的业务写入随之回滚。

## 特权入口要表态

- 能力的最低角色是超级管理员、方法不是 GET 的入口（现在是 `/api/admin/**` 的写方法、`DELETE /api/game`、`POST /api/edit`）必须在 `kunRoute` 写 `audit: ['动作', …]` 或 `audit: { exempt: '理由' }`。运行期不读这个字段，`kunRoute` 不替 handler 写日志。
- `app/api/__tests__/routeManifest.test.ts` 拿声明与该 route 文件导入闭包里的写入调用两边对账：声明了的要写得到，写得到的要声明。删号入口因此连清除器会记的几个删除动作一起声明。
- 调用上的 `action` 必须是字面量，或两支都是字面量的三元。
- 闭包按文件算，所以同一个 route 文件里各方法声明的动作不许重复：新增方法要有自己的动作名。
- 每个登记的动作都要有入口声明；没有入口的写者登记在 `SYSTEM_AUDIT_ACTIONS`。
- 「每个入口会记下什么」的全表是快照 `app/api/__tests__/__snapshots__/routeManifest.txt`。
- role 3 的入口（标签、会社、重写、换封面）目前不留痕，等裁定，不要按 `role >= 3` 自动加。

## 后台改用户（`PUT /api/admin/user`）

- 它是合并契约：`validations/admin.ts` 的 `adminPatchUserSchema` 除 `uid` 外全部可选，请求只带这次改了的键，没带的列不写。不要改回整行提交：没改的列会以快照值写回，静默回滚列表加载之后别处的改名、升权、封禁与计数。
- schema 用 `strictObject` 是有意的：旧页面的整行请求体整个拒绝（「页面版本已过期」），不剥掉未知键接着覆盖。
- 计数列只收差值（`moemoepointDelta`）或清零（`resetDailyImageCount`），不收绝对值。
- 请求体由 `components/admin/user/changes.ts` 的 `kunAdminUserChanges` 与列表里这一行的值比出来，只差前后空白不算改。应答是写后读回的可编辑列（`AdminUserPatchResult`），弹窗与列表合并它。
- 列的规则（改名规则与查重、邮箱查重、`canAssignRole`）只在带了这一键且值与原值不同时才判。
- 超级管理员账号（`isSuperAdminRole`）的邮箱、密码、角色、状态在后台一律拒绝，带了键就拒、不看值；`POST /api/admin/user/2fa/disable` 也不关超管的两步验证。这些由本人经带二次验证的自助入口改，这一条同时挡住在后台封禁、降权自己。
- 每次保存都调 `finishKunSecurityEvent` 删光会话，不按改了哪些列收窄。
- 往表单里加一列：schema 加一个可选键，`kunAdminUserChanges` 加一条比较。
