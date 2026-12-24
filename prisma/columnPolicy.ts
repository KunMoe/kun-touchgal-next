import type { KunRow } from '~/prisma/builder'

// 列级分级表: 每一列能不能离开数据访问层由这里决定, 不由每个出口各自手写白名单。
// 被隐藏的列 (contact / secret / telemetry) 只能点名读取: 对有隐藏列的表发「没写 select 的读」
// (整行读取、include 进来的整个关系、create / update / delete 返回的整行) 会被客户端的中间件
// 拒绝执行 (prisma/hiddenColumnGuard.ts), 整行进了响应或日志这件事因此发生不了。
//
// 取回约定:
//   - 这几张表的读写一律写 .select(...), include 它们的关系时在回调里写 .select(...)。
//     真正要读被隐藏列的地方把列名写进 select, 结果类型随之精确, 事务内外一样。
//   - 只要影响行数的写用 updateAndCount / deleteAndCount / createAndCount: 它们不返回行,
//     不需要 select; 聚合与计数同样不受限。
//   - 不要为了「拿到整行」把全部列名列一遍。
//
// schema 给 user 加了列、跑过 prisma:generate 之后, 下面的 satisfies 要求先给新列分级。

// public: 任何人可见; self: 本人或管理端可见; contact: 联系方式;
// secret: 凭据, 只在校验处读; telemetry: 运营记录; internal: 只供服务端逻辑使用
export type ColumnClass =
  'public' | 'self' | 'contact' | 'secret' | 'telemetry' | 'internal'

export const USER_COLUMN_CLASS = {
  id: 'public',
  name: 'public',
  avatar: 'public',
  bio: 'public',
  role: 'public',
  status: 'public',
  register_time: 'public',
  moemoepoint: 'public',
  created: 'public',
  email: 'contact',
  password: 'secret',
  two_factor_secret: 'secret',
  two_factor_backup: 'secret',
  ip: 'telemetry',
  last_login_time: 'telemetry',
  enable_email_notice: 'self',
  allow_private_message: 'self',
  blocked_tag_ids: 'self',
  daily_image_count: 'self',
  daily_check_in: 'self',
  daily_upload_size: 'self',
  enable_2fa: 'self',
  avatar_status: 'internal',
  bio_status: 'internal',
  security_stamp: 'internal',
  updated: 'internal'
} as const satisfies Record<keyof KunRow<'user'>, ColumnClass>

const HIDDEN_CLASSES = ['contact', 'secret', 'telemetry'] as const
type HiddenClass = (typeof HIDDEN_CLASSES)[number]

type HiddenColumn<T extends Record<string, ColumnClass>> = {
  [K in keyof T]: T[K] extends HiddenClass ? K : never
}[keyof T]

const hiddenOf = <T extends Record<string, ColumnClass>>(table: T) =>
  Object.keys(table).filter((column) =>
    (HIDDEN_CLASSES as readonly string[]).includes(table[column])
  ) as HiddenColumn<T>[]

// 表名 → 只能点名读取的列。
// shop_code.code 是商店的兑换码: 只该出现在买家本人的订单里, 整行读取 (后台的码池统计、
// 商品列表) 不该带出来。它要原样交给买家, 所以是明文落库, 不在下面的 SECRET_STORAGE 里
export const KUN_HIDDEN_COLUMNS = {
  user: hiddenOf(USER_COLUMN_CLASS),
  oidc_client: ['client_secret'],
  shop_code: ['code']
} as const satisfies {
  user: string[]
  oidc_client: (keyof KunRow<'oidc_client'>)[]
  shop_code: (keyof KunRow<'shop_code'>)[]
}

// 秘密列怎样落库, 一处可查。hash: 只能比对 (密码); hmac: 带 pepper 的 HMAC, 只能比对
// (备份码); aead: 可还原的密文 (lib/crypto/secretBox.ts), 校验时要明文 (TOTP 种子、
// client_secret_basic)。分级表里新增 secret 类的列, 要先在这里写出它的落库方式
type SecretStorage = 'hash' | 'hmac' | 'aead'
type UserSecretColumn = {
  [
    K in keyof typeof USER_COLUMN_CLASS
  ]: (typeof USER_COLUMN_CLASS)[K] extends 'secret' ? K : never
}[keyof typeof USER_COLUMN_CLASS]

export const SECRET_STORAGE = {
  user: {
    password: 'hash',
    two_factor_backup: 'hmac',
    two_factor_secret: 'aead'
  },
  oidc_client: { client_secret: 'aead' }
} as const satisfies {
  user: Record<UserSecretColumn, SecretStorage>
  oidc_client: Record<
    (typeof KUN_HIDDEN_COLUMNS.oidc_client)[number],
    SecretStorage
  >
}
