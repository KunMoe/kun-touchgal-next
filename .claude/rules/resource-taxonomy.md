---
paths:
  - 'constants/resource.ts'
  - 'constants/__tests__/resource.test.ts'
  - 'validations/resourceTaxonomy.ts'
  - 'validations/game.ts'
  - 'validations/__tests__/resourceTaxonomy.test.ts'
  - 'scripts/taxonomy/**'
  - 'app/api/game/resource/{create,update}.ts'
  - 'server/moderation/appeal.ts'
  - 'components/game/resource/publish/ResourceDetailsForm.tsx'
  - 'components/game/header/Tags.tsx'
  - 'utils/game/getGamePageTitle.ts'
---

# 资源分类的词表与变更流程

指类别、类型、语言、平台、模拟器类型与模型型号六个字段。

## 判据在哪

- 取值在 `constants/resource.ts`。一行数据哪里不合词表与联动规则，由 `validations/resourceTaxonomy.ts` 的 `findTaxonomyViolations` 判定：`validations/game.ts` 的类别联动与两条条件必填从它读，全表核查 `pnpm taxonomy:verify` 拿它判库里的行。
- 各字段自己的 `refine(includes)`、`min` 与文案留在 schema 里，不要换成 `z.enum`：报错路径会从 `type` 变成 `type.<下标>`，对象级的 `superRefine` 也不再执行。两边由 `validations/__tests__/resourceTaxonomy.test.ts` 的对照用例保持一致。
- 两条联动的触发值（平台含 `emulator`、类型含 `ai`）另按字面量出现在下面几处，改触发值要一起改：
  - 落库前的归一化：`app/api/game/resource/create.ts`、`update.ts`。
  - 表单的字段显隐：`ResourceDetailsForm.tsx`。
  - 申诉内容：`server/moderation/appeal.ts`。
- 同一份词表的几张平行表（取值列表、文案表、下拉选项、按类别的分组）由 `constants/__tests__/resource.test.ts` 核对键集。
- 不给这些列加数据库 CHECK：`NOT VALID` 的约束照样校验之后的 UPDATE，残留行上的下载计数、隐藏与审核写入都会失败。等核查在生产上为 0 再评估。
- `recalcGameType` 不要按词表过滤：那会把残留藏起来，核查就看不见了。

## 一次变更做完没有，只看核查

- 库对这些列不设约束，代码里删掉一个值，库里带着它的行不会跟着变。判据是 `pnpm taxonomy:verify` 的退出码：0 是没有任何一行带着词表外的值，非 0 是还有残留或者没查成，输出里写明是哪一种。迁移脚本自己的「已完成」判断不算数。
- 范围是 `game_resource` 全表（不分 status、发布者与类别），加上 `game` 上由 `recalcGameType` 聚合出来的 `type` / `language` / `platform`。
- 它开只读会话、分批读，可以直接对生产库跑。残留逐行列出、不截断，多时存成文件：`pnpm -s taxonomy:verify > 文件 2>&1`（没通过时结论那一行在标准错误）。`--ids` 另外给拦收尾的资源 id 与作品 id。
- 有一类行它看不见：新旧词表里同名的值。这类行的收尾判据只能是迁移自己冻结的来源边界（上线时刻或目标 id 集）以内的行全部处理完。
- 核查里「不拦收尾」的是行自身不完整（平台为空、选了模拟器平台却没有模拟器类型等），怎么补由站长逐条裁定。每个字段最多 10 项是表单的限制，核查不管。
- `game.type` 里的 `'patch'` 不豁免。它可能是已删除的同步任务打的标记，也可能是资源的旧值聚合上来的，清法都是重算。

## 只加值

- 改 `constants/resource.ts` 里这份词表的每张平行表。
- 平台另有两处：`components/game/header/Tags.tsx` 的 `DISPLAY_PLATFORM_MAP`（没登记的平台在作品页不显示）与 `utils/game/getGamePageTitle.ts`。

## 删值或换值：分三步

不要在一次部署里直接删：代码先删、数据留到之后的话，期间带旧值的资源一编辑就被校验拦下。

1. expand 部署
   - 新值进词表；被删的值挪进 `constants/resource.ts` 里新建的 `LEGACY_*` 列表。
   - 校验在过渡期继续放行旧值，字段的 `refine` 与类别联动都要认。对照用例随之改成「放行的输入里，判据报的成员违规只能是过渡中的旧值」。判据照旧把它报为词表外的值。
   - 界面不提供这个选项，也不给它加回 `*_MAP` 文案：旧值在迁移前显示成空白是既有裁定。
   - 新旧词表里同名的值在这一步冻结来源边界，迁移只动边界以内的行。
2. 迁移数据，直到 `pnpm taxonomy:verify` 以 0 退出
   - 迁移脚本对自己改过的每个作品调 `recalcGameType`，传事务。
   - 资源行都干净之后派生列还有残留的（`--ids` 的作品清单），没有现成的命令入口：写一个一次性脚本逐个调它，再 `pnpm search:reconcile --enqueue-only` 让搜索索引跟上。
3. contract 部署
   - 删掉 `LEGACY_*` 与过渡代码，部署之后再跑一次核查：过渡期里校验还放行旧值，核查到 0 之后仍可能被写回。
   - 过渡代码的注释里写明，删除判据就是这条命令以 0 退出。

只是删值、且旧值到新值的映射确定时，可以先迁移、再部署删除、再跑一遍补漏，同样以核查为 0 收尾。
