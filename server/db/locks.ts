import type { KunTx } from '~/prisma/index'

// LOCK_PROTOCOL —— 应用事务的加锁方向与已知逆序。全仓只写在这里
//
// 为什么只写在一处: 锁序曾经靠各站点互相引用的注释承载 (「task → 内容行, 与 worker apply
// 对齐」)。apply 反转取锁顺序 (3ec49e2b) 时, 描述它的三处注释没有人改, 假话留在原地, 对应的
// 互等也跟着回来。所以:
//   - 站点注释只写本事务自己取了什么锁、为什么; 提到别的路径时引用这里的规则
//     (「LOCK_PROTOCOL 规则 P」「已知逆序 R3」), 不复述对方的取锁顺序
//   - 改了某条路径的取锁顺序, 改这里的规则或登记; 新发现的逆序先登记再修
//   - 这里写的是代码现状, 不是愿望: 规则后面的「例外」与下面的登记都是真的
//
// 锁模式 (规则都靠这三条):
//   - FOR KEY SHARE (KS): 外键检查对父行取的锁, 也用来钉住「这一行别被删」。与 NKU 相容,
//     与 FOR UPDATE、DELETE、改键列 (唯一索引列) 的 UPDATE 冲突
//   - FOR NO KEY UPDATE (NKU): 改非键列的 UPDATE 取的锁, lockGameRows 取的也是它。NKU 之间互斥
//   - FOR UPDATE (FU): 内容行的显式锁; DELETE 与改键列的 UPDATE 同级。与以上全部冲突
//
// 规则 (同一个事务里的先后):
//
//   C  内容行排在 game 行、从属行与作者 user 行的写之前。game_resource / game_comment /
//      game_rating 的显式锁用 FU, 一条语句 ORDER BY id, 守卫在这把锁下复检 (下载计数只自增,
//      靠 UPDATE 自己取的 NKU)。删评论先锁根 (升序), 再把整棵回复子树锁到不再变化。删资源先锁
//      资源行, 再升序锁住它们下面的评论行 (随级联删除), 之后才拿 game 行。显式锁里
//      能排在内容行前面的只有: A 里作为事务首条的通告锁、U 里审核裁决对 user 行取的锁、P 的
//      例外 (对 game 取的 KS)、K 里回复对游戏取的 KS。级联是另一回事: 删游戏先拿 game 行、
//      后级联到评论 / 评价行 (P 的例外就是为它)
//   P  game 行在内容行之后。写内容会让计数触发器 (公开资源、公开的游戏级评论、收藏) 在语句
//      内部 UPDATE game, 这把锁取在哪一刻由写语句决定, 调用方挪不动。所以:
//        - 一批内容可能跨多个游戏时, 锁完内容行之后、第一条会触发计数的写语句之前调
//          lockGameRows (资源迁移 / 删除、评论删除)。评论迁移收数组却不预锁: 现有调用方
//          都只传一条, 给它加批量调用方之前先补上
//        - 不要在碰内容行之前先对 game 行取 NKU / FU: 资源编辑是「资源行 FU → game.update」
//      例外 (KS 钉住): 评论的变更 (迁移、编辑、删除, 以及先锁评论行的审核裁决与申诉处理) 和
//      放行公开评价的评价删除 (只删非公开评价的不改统计, 不钉), 在锁内容行之前先对 game 取 KS;
//      收藏 / 取消收藏在碰收藏关系行之前同样先钉 (取消收藏删关系行, 计数触发器随即改 game 行)。删游戏是「资源行 → game 行 FU → 级联的评论 /
//      评价」, 评论 / 评价行它不预锁; 子表一侧钉住 game 就排在它前面或后面, 不会各拿一把。KS 与
//      NKU 相容, 不与本条的其它路径成环。不要反过来让删游戏预锁评论行: 回复是「游戏 KS →
//      父评论 KS」(规则 K), 那样两边成环。资源删除锁资源下的评论行时不钉 game: 它先拿着
//      资源行, 删游戏预锁全部资源行, 两边在资源行上排队
//   S  内容行的从属行 (moderation_task、moderation_appeal、game_report、game_resource_link):
//      同一个事务里还要取内容行或 game 行锁的路径, 只在持有所属内容行的锁之后才写或删从属行。
//      要认领申诉 / 举报并删除或迁移内容的入口, 先锁内容行、再认领。从属行与 game 行的写锁
//      之间不排先后 (审核裁决先认领任务、之后迁移命令才对 game 取 NKU, 内容命令相反): 两边都
//      先在同一条内容行上串行。全程只取从属行这一把锁的写者 (审核 worker 写任务行、试运行与转人工的裁决、提交
//      举报) 不在此列, 一把锁成不了环
//   K  往内容行下面挂东西的插入 (回复、资源评论): 回复在插入之前按「资源 → 游戏 → 父评论」显式
//      取 KS, 与级联删除同向; 资源下的一级评论只显式取资源的, 游戏的 KS 来自 INSERT 的外键检查。
//      评论的点赞 / 取消点赞在动点赞行与这条赞的站内信之前先对评论行取 KS: 删这些行的评论删除、
//      资源删除都拿着评论行的 FU, 两边在评论行上排队。删号收尾的 user.delete 也经级联删被删
//      用户自己的点赞行与站内信, 它不碰评论行: 只可能与这个用户自己在途的请求互等, 收尾有
//      retry: 2
//   U  作者 user 行的写 (萌萌点) 排在内容行与 game 行之后, 不预先锁。审核裁决一开始就取
//      user 行, 但内容类任务取的是 KS (与 NKU 的写相容), 取 FU 的头像 / 签名任务不碰内容行。
//      删号的收尾先对被删用户取 FU, 但名下还有内容时不写、直接提交; 清除器调用的删除服务
//      不碰 user 行。管理审计的插入 (server/audit/adminAudit.ts) 经外键检查对操作者自己的
//      user 行取 KS, 写在事务里靠后的位置 (删游戏时在 game 行的 FU 之后): 同样是「user 行
//      在后」, 只会与删除这位管理员账号的收尾互等。每日重置 (server/tasks/resetDailyTask.ts)
//      先对 admin_setting 的日戳行取 NKU (这一行没有别的写者), 再由一条 UPDATE 按扫描顺序对
//      日计数非 0 的 user 行取 NKU; 不碰内容行与 game 行。一条语句锁住多个 user 行这一点
//      与它还是自动提交的单条语句时相同: 与同时拿着不止一个 user 行的事务可能互等 (读代码),
//      被回滚的若是它, 日戳跟着回滚, 下一分钟重来。提交创作者申请 (server/ticket/creatorApplication.ts)
//      的第一条语句是对申请人自己的 user 行取 FU, 让同一个人的提交排队; 之后只读计数、插入申请
//      行 (外键检查对同一行取 KS, 已被 FU 覆盖), 不碰内容行与 game 行。
//      屏蔽标签与删标签: deleteTag (app/api/tag/delete.ts) 先对 game_tag 取 FU, DELETE 之后由
//      game_tag_blocked_ids_trg_del (迁移 0034) 按 user.id 升序对屏蔽了该标签的 user 行取 NKU;
//      addBlockedTag (app/api/user/setting/blocked-tag/route.ts) 同向取「game_tag KS → 本人
//      user NKU」(KS 与计数触发器 / batchTag / 删号置空的 NKU 均相容), deleteBlockedTag 只取
//      本人 user NKU。删号收尾 (user FU → game_tag.user_id 置空 NKU) 与 deleteTag 只有在被删
//      用户同时是该标签的创建者且屏蔽了该标签时才会在这一对行上反序, 两边均带 retry: 2。
//      migration/tagCleanup/migrate.ts 的合并同向 (两条标签按 id 升序取 FU → 屏蔽了被并掉那条的
//      user 行按 id 升序取 NKU), 也带 retry: 2 (一次性脚本, 归档后删掉这一句)
//   A  通告锁: mailCampaign 与 favoriteFolderCreate 是事务的第一条语句 (后者只写收藏夹行,
//      不碰内容行与 game 行); ratingStat 排在评价行之后 (写完评价再重算
//      统计), 一批游戏按 id 升序。点赞与收藏不取通告锁 (481003 / 481004 已退役, 见下面的
//      RETIRED_ADVISORY_DOMAIN): 收藏与评论点赞的第一条语句是各自的钉锁 (P 的例外、K),
//      评价与资源点赞直接写点赞行
//   G  商店的购买 (app/api/shop/order/service.ts) 自成一组, 不碰内容行与 game 行: 第一条语句是
//      买家自己 user 行上的条件扣点 (spendOnShopOrder, NKU; 同一个人的并发购买在这里排队, 之后的
//      限购计数是新语句、看得见排在前面的那一单) → 读商品、数限购 (不加锁) → 认领一枚码
//      (FOR UPDATE SKIP LOCKED: 被锁着的码跳过, 从不等待) → 插入订单。之后的外键检查对 user 行、
//      商品行、码行取 KS: user 行与码行已被本事务更强的锁覆盖, 商品行上的 KS 与后台改商品的 NKU
//      相容; 流水的插入同样只对买家自己的 user 行取 KS; 撞 (user_id, request_key) 唯一索引的是同一个
//      人已经提交的订单 (同一个人在 user 行上排着队), 不等待。所以它只在第一条语句上等锁, 那时手里
//      什么都没有, 不会出现在任何环里。成立的前提 (改动任何一条先回来重判):
//        - 后台改商品只做非键 UPDATE, 不对商品行取 FU; 商品表除主键外不设唯一列 (改唯一列的
//          UPDATE 取 FU, 与 KS 冲突); 商品不删除 (订单对它 RESTRICT), 不卖了就下架
//        - 清理码是一条平铺 WHERE 的 DELETE … WHERE claimed_at IS NULL: 碰上在途认领锁着的那一行
//          就等它提交, 拿到之后按这一行复检 WHERE, 已认领的跳过; 购买一侧 SKIP LOCKED, 不等它
//          正删着的行。清理与导入的审计插入在码的写之后对操作者自己的 user 行取 KS (同规则 U)
//        - 导入的码先去重、按码元升序排好, 再一条 createAndCount(…, { onConflict: 'skip' }): 两次有交集
//          的导入以同样的顺序碰 code 的唯一索引, 后到的只等先到的提交。购买不插入码
//      删号的收尾先对被删用户的 user 行取 FU, 与他在途的购买在这一行上排队, 之后经级联删掉他的
//      订单与流水 (删子行不锁父行: 码行不动, claimed_at 留着, 卖出的码不回码池)
//   M  game 行的显式锁默认用 lockGameRows (NKU)。自己写锁语句的只有这几处, 理由写在站点上:
//      app/api/edit/update.ts 取 FU (要改唯一索引列, 先弱后强会与取 KS 的插入互等);
//      server/game/delete.ts 在 DELETE 之前先取 FU (挡住往这个游戏下面插内容的 KS, 拿到之后
//      才收集级联会带走的内容: 之前收集的话, 其间提交的内容的待审任务清不到);
//      pinGameRowsOfComments、server/content/rating/remove.ts 与
//      app/api/game/favorite/route.ts 取 KS (P 的例外);
//      app/api/game/comment/create.ts 回复时取 KS (规则 K);
//      server/storage/gameBanner.ts 取 NKU (同一条语句要在锁下读出 banner);
//      migration/purchaseSection/migrate.ts 取 FU (一次性脚本, 要回填 dlsite_code / steam_id 这两个
//      唯一索引列; 不碰内容行与 user 行。脚本归档后删掉这一句)
//
// 已知逆序: 两条路径按相反的先后取同一对互斥的锁。「读代码」指按语句顺序成环、没有在真库上
// 复现过。修任何一条都先写真库的两事务复现, 新顺序不更差才合入 (「删号先锁 user 行」
// 9aff4253 就是实测更糟之后撤回的)。复现的写法见 __tests__/lockOrder.db.test.ts: 一条原生
// 连接按对面那条路径的先后取两把锁, 被测的真实入口夹在中间起跑。编号不重排, 关掉的挪到下面。
//
// 未关闭:
//   R5 评论批删: 根升序、子树在后, 不是全局升序。两批的根互相落在对方的子树里时互等。
//      后台批删有 retry: 2, 前台删评论没有。读代码
//   R6 级联不预锁 game 行: 删收藏夹与删号收尾的 user.delete (都带 retry: 2) 经收藏计数
//      触发器按级联的扫描顺序逐个锁 game 行。对手: 删游戏 (game 行 → 级联到收藏关系行;
//      它也带 retry: 2。删收藏夹对它在真库上必现, lockOrder.db.test.ts 守着「被回滚后重放、
//      两边都做完」), 按 id 升序持有多个 game 行的批量, 或另一次这样的级联 (后两种读代码)。
//      同一个形状里单行的那一支 (取消收藏) 已关闭, 见下
//   R7 举报处理的「不删除」分支 (app/api/admin/report/handle/service.ts): 不锁内容行就认领
//      举报行, 违反 S。对手: 把同一批举报级联置空的内容删除。处理入口有 retry: 2。读代码
//   R8 评价的迁移 / 编辑 (评价行 → 统计行的 upsert; 不钉 game, 评价删除才钉) ↔ 删游戏。分情况:
//      游戏没有统计行时 upsert 的外键检查要 game 的 KS, 真库上必现 (建档与发评价都会建统计行,
//      重算不删它, 只有早于统计表的存量才可能没有); 有统计行时取决于 game 上各外键级联的先后
//      (RI 触发器按名字序): 先删评价行不成环, 先删统计行则读代码成环。按迁移回放出来的库与
//      生产库 (2026-11-29 查过) 都是评价先于统计行, 生产库里也没有「有评价却没有统计行」的游戏:
//      眼下触发不了。这个先后来自触发器名字, 不是被约束住的: 重建这两条外键之一或重建库之后
//      要重查 —— pg_trigger 连 pg_constraint (tgrelid = 'game'::regclass、contype = 'f'、
//      tgtype & 8 = 8) 按 tgname 排, 看 game_rating 与 game_rating_stat 谁在前 (名字按文本比,
//      OID 位数不同时与创建先后相反); 再数有评价却没有统计行的游戏。修法与 R4 相同 (评价一侧
//      先钉 game 行), 没有做
//
// 已关闭 (复审时不要再立案; 数字是真库探针每 30 轮里的死锁次数, 取自各提交的正文):
//   - 481001 通告锁 ↔ game 行: c346323c 统一成「game 行 → 通告锁」, 随后 481001 退役
//   - 隐藏 / 屏蔽 (任务 → 内容行) ↔ 审核裁决、后台批删: fa91a5f1, 4–29 次 → 0
//   - 申诉处理 (申诉行 → 内容行) ↔ 后台删除: f2957b70, 14–30 次 → 0; 两个分支的 retry: 2 留作兜底
//   - 跨游戏的批量内容让触发器按内容行的顺序锁 game 行: c346323c (规则 P), 7–9 次 → 0
//   - 回复 / 资源评论 ↔ 删资源、删游戏: f4ff0bd8 (规则 K)
//   - 收回奖励的删除先锁 user 行 ↔ 点赞、发布公开资源: b9415187 (规则 U), 2/2 → 0/2
//   - 删号 (单个 Serializable 事务) ↔ 点赞、申诉处理、本人删资源、评分统计: 2afc86f1 改成分批
//     清除加收尾。新实现没有再跑过探针
//   - R1 下载计数 (game 行 → 资源行) ↔ 资源编辑、删除、迁移、删游戏 (资源行 → game 行):
//     下载改成「资源行 → 链接行 → game 行」。lockOrder.db.test.ts 的 R1, 改之前必现
//   - R2 发布被拦截 / 待初审的资源 (作者 user 行 → game 行; 这类资源不触发计数, 发奖励之后
//     才第一次对 game 行取 NKU) ↔ 收回发布奖励的资源删除 (game 行 → user 行): 发奖励挪到 game 行
//     之后。lockOrder.db.test.ts 的 R2, 改之前必现
//   - R3 资源删除 (先删资源评论的待审任务 / 申诉, 之后才经级联碰评论行) ↔ 这些评论的审核裁决、
//     申诉处理 (评论行 → 任务 / 申诉): 评论的任务与申诉改在资源删除之后按删除前收集的评论 id 清,
//     同时关掉「删除途中提交的评论申诉成为孤儿」的窗口。lockOrder.db.test.ts 的 R3, 改之前必现
//     (R9 的评论行锁之后, 资源删除在那条锁语句上就排到对手后面: 这组用例不再区分清理排在
//     删除之前还是之后, 那个先后由 remove.test.ts 的语句序列钉着)
//   - R4 删游戏 (game 行 → 级联的评论行) ↔ 公开的游戏级评论的裁决、屏蔽、被拦截的编辑、删除
//     (评论行 → 经计数触发器或 lockGameRows 到 game 行): 评论一侧先钉住 game 行 (规则 P 的
//     例外)。lockOrder.db.test.ts 的 R4 (屏蔽、前台删除、审核裁决、申诉处理四个入口), 改之前必现
//   - R9 资源删除 (资源行 → game 行的 NKU → 级联删资源评论行) ↔ 一批里同时有这个资源下的评论与
//     同一游戏的公开游戏级评论的评论批删 (钉 game → 评论行 → lockGameRows 的 NKU; KS 的钉锁
//     管不到, NKU 与 KS 相容; 删号的清除器一批删 100 条评论, 两种混在一批是常态): 资源删除在拿
//     game 行之前先升序锁住资源下的评论行 (规则 C)。lockOrder.db.test.ts 的 R9, 改之前必现
//   - R6 里取消收藏的一支 (收藏关系行 → 经计数触发器到 game 行) ↔ 删游戏 (game 行 → 级联到
//     收藏关系行): 收藏 / 取消收藏在碰关系行之前先钉住 game 行 (规则 P 的例外)。
//     lockOrder.db.test.ts 的 R6, 改之前必现
//   - R10 取消评论点赞 (点赞行 → 这条赞的站内信) ↔ 删评论、删资源 (先按链接删评论区的站内信,
//     之后才经级联删到点赞行): 评论点赞先对评论行取 KS, 与拿着评论行 FU 的删除在评论行
//     上排队 (规则 K; 删资源一侧靠的是 R9 加的评论行锁)。lockOrder.db.test.ts 的 R10, 改之前必现

// 锁只在事务里才持有到提交。KunTx 在类型上也接受顶层 prisma (它是结构超集), 而顶层客户端
// 每条语句各用一条自动提交的连接: 锁在语句结束时就放了, 串行化静默失效、测试照样全绿。
// 「几条语句必须同进同退」的写者也用它 (server/points/account.ts 的改余额与记流水)。
// 判据: 顶层客户端有管连接的 connect / close, 事务客户端没有 (transaction 两边都有, 在事务上是
// 保存点, 不能拿来区分)。由 __tests__/locks.sql.test.ts 对着真实的客户端钉住, 升级后变红就先看这里
export const assertInteractiveTx = (client: KunTx): void => {
  if ('connect' in client) {
    throw new Error(
      '[tx] 这里的语句必须发在事务客户端上: 顶层 prisma 是自动提交, 语句一结束锁就放了, 前后几条语句也不在同一个事务里'
    )
  }
}

// game 聚合 (type / language / platform、resource_update_time 与触发器维护的计数列) 唯一的
// 互斥量: game 行上的 FOR NO KEY UPDATE, 按 id 升序。
//
// 两种用法:
// 1. 重算聚合 (recalcGameType) 的第一条语句: 拿到行锁之后的读是新语句、新快照, 看得见已提交
//    的资源集, 「读全部公开资源 → 写三列」因此是原子的
// 2. 批量写内容行之前的预锁: 计数触发器 (resource_count / comment_count) 是行级的, 语句改到
//    哪一行内容, 就在那一刻去 UPDATE 它所属的 game。一批内容跨多个游戏时, game 行的加锁
//    顺序于是跟着内容行的处理顺序走, 两个互不相交的批次会在 game 行上反序互等。先按 game id
//    升序把这些行锁住, 触发器再来只是重入。须排在锁完内容行之后、第一条会触发计数触发器的
//    写语句之前 (见 LOCK_PROTOCOL 的规则 P)
//
// 用 FOR NO KEY UPDATE: 与触发器里的 UPDATE 同级; FOR UPDATE 会和并发 INSERT 经外键对
// game 行取的 FOR KEY SHARE 冲突。顶层 SELECT 的加锁节点在排序之上, 先排后锁
export const lockGameRows = async (tx: KunTx, gameIds: number[]) => {
  assertInteractiveTx(tx)
  if (!gameIds.length) {
    return
  }
  await tx.orm.public.game
    .where((game) => game.id.in(gameIds))
    .select('id')
    .orderBy((game) => game.id.asc())
    .forNoKeyUpdate()
    .all()
}

// 评论的变更 (迁移、编辑、删除, 以及先锁评论行再调它们的入口) 在锁评论行之前, 先对所属的
// game 行取 FOR KEY SHARE (LOCK_PROTOCOL 规则 P 的例外)。删游戏是「game 行 (FOR UPDATE,
// 随后 DELETE) → 级联的评论行」; 评论一侧若先锁评论行、再由计数触发器去改 game 行, 两边互等。
// 钉住之后删游戏排在本事务后面 (FOR UPDATE 与 KEY SHARE 冲突); 它先到的话这里等它提交, 之后
// 评论行已经不在。
// KEY SHARE 与随后触发器、lockGameRows 取的 FOR NO KEY UPDATE 相容: 同一游戏下的两条评论
// 变更不会因为都钉着 game 行而互等。评价删除有同样的钉法 (server/content/rating/remove.ts)
export const pinGameRowsOfComments = async (
  tx: KunTx,
  commentIds: number[]
) => {
  assertInteractiveTx(tx)
  if (!commentIds.length) {
    return
  }
  await tx.orm.public.game
    .where((game) => game.comment.some((comment) => comment.id.in(commentIds)))
    .select('id')
    .orderBy((game) => game.id.asc())
    .forKeyShare()
    .all()
}

// 通告锁域 (pg_advisory_xact_lock 的首参)。全仓的域号只在这里分配: 新域取没用过的下一个号。
// lockAdvisory 只收键名, 不收数字, 两个域撞号在调用点上写不出来
export const ADVISORY_DOMAIN = {
  // 第二参: game.id。同一游戏的评分统计重算串行 (server/game/rating/stat.ts)
  ratingStat: 481002,
  // 第二参固定为 0: 全站同一时刻至多一个进行中的群发 (server/mail/campaign.ts)
  mailCampaign: 481005,
  // 第二参: user.id。同一用户新建收藏夹串行, 让数量上限闸门在并发下成立
  // (app/api/user/profile/favorite/folder/create.ts)
  favoriteFolderCreate: 481006
} as const

export type AdvisoryDomain = keyof typeof ADVISORY_DOMAIN

// 不经 lockAdvisory 取的域。迁移执行器 (scripts/db/lib/runtime.ts) 在自己的 pg 连接上取
// 会话级的 (481010, 0): 同一个库上同时只跑一个执行器
export const EXTERNAL_ADVISORY_DOMAIN = {
  migrationRunner: 481010
} as const

// 退役的域, 号不复用: 历史记录与排障时在 pg_locks 里看到的 classid 只该有一个含义。
// gameType: 同一游戏的聚合重算曾按 (481001, game.id) 串行, 现在由 lockGameRows 的行锁承担
// (两把总是相邻获取的锁并成一把)。
// favoriteFolder / likeToggle: 收藏曾按 (481003, 收藏夹 id)、三种点赞曾按 (481004, 点赞者 uid)
// 串行, 为的是让「读当前状态再翻转」的 toggle 可线性化。请求改成期望状态、事务内的副作用以
// 关系行的 count 为门之后 (T54), 同一 (用户, 目标) 的并发请求由关系表的复合唯一约束排成先后,
// 不再需要它们。两把锁的键比 (用户, 目标) 粗, 去掉之后同一用户对不同目标的点赞、同一收藏夹
// 里不同 Galgame 的收藏也并行了: 它们之间没有共享的关系行, 共享的作者 user 行只被单条自增
// 的 UPDATE (萌萌点) 写、排在事务最后, 收藏夹行上只有外键检查取的 KEY SHARE; 通知的 link
// 带目标 id, 不会互相去重或误删 (评论旧通知的 OR 条件可能两边都命中同一条, 后到的 DELETE
// 跳过已删的行)。真库契约在 app/api/game/__tests__/like.db.test.ts 与
// app/api/game/favorite/__tests__/route.db.test.ts, 契约里第三条连接全程占着这两把锁
export const RETIRED_ADVISORY_DOMAIN = {
  gameType: 481001,
  favoriteFolder: 481003,
  likeToggle: 481004
} as const

// 事务级通告锁: 提交 / 回滚时自动释放。锁函数返回 void, 不声明结果列, 所以走 execute。
// 传数组时按键升序逐个取: 重叠的两批不论各自的键怎么排都不会在这一个域里反序。键以一个逗号
// 分隔的字符串绑定, 不用 ~/prisma/builder 的 kunIntArray: 这个文件只许类型导入, 迁移执行器要在
// 契约还没生成时从它取域号 (lint 的 kun/inv-lock-02)
export const lockAdvisory = async (
  tx: KunTx,
  domain: AdvisoryDomain,
  keys: number | readonly number[]
): Promise<void> => {
  assertInteractiveTx(tx)
  const namespace = ADVISORY_DOMAIN[domain]
  const { sql } = tx.raw
  await tx.execute(
    typeof keys === 'number'
      ? sql`SELECT pg_advisory_xact_lock(${namespace}, ${keys})`
          .affectedCount()
          .build()
      : sql`
          SELECT pg_advisory_xact_lock(${namespace}, ordered.key)
          FROM unnest(string_to_array(${keys.join(',')}, ',')::int[]) AS ordered(key)
          ORDER BY ordered.key`
          .affectedCount()
          .build()
  )
}
