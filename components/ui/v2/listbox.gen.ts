// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (listbox、listboxItem、listboxSection) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

// @heroui/theme 的 listbox / listboxItem / listboxSection 就是 menu / menuItem / menuSection 本身 (主题包的 listbox.mjs 只是改名再导出)
export {
  v2Menu as v2Listbox,
  v2MenuRac as v2ListboxRac,
  v2MenuItem as v2ListboxItem,
  v2MenuItemRac as v2ListboxItemRac,
  v2MenuSection as v2ListboxSection,
  v2MenuSectionRac as v2ListboxSectionRac
} from './menu.gen'
export type {
  V2MenuSlot as V2ListboxSlot,
  V2MenuProps as V2ListboxProps,
  V2MenuItemSlot as V2ListboxItemSlot,
  V2MenuItemProps as V2ListboxItemProps,
  V2MenuSectionSlot as V2ListboxSectionSlot,
  V2MenuSectionProps as V2ListboxSectionProps
} from './menu.gen'
