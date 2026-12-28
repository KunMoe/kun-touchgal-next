---
paths:
  - 'server/ticket/**'
  - 'prisma/schema/ticket.prisma'
  - 'constants/ticket.ts'
  - 'types/api/apply.ts'
  - 'app/apply/**'
  - 'app/admin/{creator,feedback}/**'
  - 'app/api/apply/**'
  - 'app/api/admin/{creator,feedback}/**'
  - 'app/api/game/feedback/**'
  - 'components/apply/**'
  - 'components/admin/{creator,feedback}/**'
---

# 工单：创作者申请与用户反馈

两张表 `creator_application` 与 `user_feedback` 在 `prisma/schema/ticket.prisma`。判定、提交与后台列表在 `server/ticket/`。不要再往 `user_message` 写工单。

## 提交

- 「能不能申请」只有 `server/ticket/creatorApplication.ts` 的 `getCreatorEligibility` 一份判定（游客 / 创作者 / 已有待审 / 可以 / 资源不够），角色读库里的，不读会话里的。`/apply` 页、`GET /api/apply/status` 与提交共用它。
- 提交在 `kunTx` 里先对申请人自己的 user 行取 `FOR UPDATE`，再判定、再插入。「一人至多一条待审」靠这个顺序，不靠库约束。
- 反馈的游戏与正文分列保存，处理时直接引用正文（按码点截 200 个）。不要再拼接成一段文本。

## 后台处理

- 同意、拒绝与处理反馈三个事务写在各自的 route 文件里，不要收进 `server/ticket/`。管理审计按入口的导入闭包对账，两个动作放进一个被共用的模块，两个入口就都「写得到」对方的动作（见 `admin-audit.md`）。
- 三者的事务第一条语句都是条件更新（`status: 'pending'` / `'open'`），命中 0 行即「已被处理」。
- 申请人取自申请行，不由请求给出。同意只提升 role 低于创作者的用户，命中 0 行不算失败，申请照样标记通过。
