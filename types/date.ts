// ISO 8601 UTC 字符串 (形如 2026-01-01T00:00:00.000Z)。
//
// 品牌只存在于编译期, 运行时就是普通字符串。唯一生产者是 utils/isoDate.ts 的
// toKunIsoDate / toKunIsoDateOrNull; 从 Redis 回读的缓存、客户端经 kunFetch 拿到的字段
// 都是隐式信任 —— 品牌拦的是「把裸 Date 或 String(date) 直接写进 DTO / 元数据汇点」这类
// 接线错误, 不是运行时校验。能写出 `as KunIsoDate` 的文件由 lint (inv-date-01) 限定
declare const kunIsoDateBrand: unique symbol

export type KunIsoDate = string & { readonly [kunIsoDateBrand]: true }
