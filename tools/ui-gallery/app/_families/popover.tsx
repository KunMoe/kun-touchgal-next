'use client'

import { Link2, Settings } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Checkbox } from '~/components/ui/Checkbox'
import { Input } from '~/components/ui/Input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '~/components/ui/Popover'
import { Tooltip } from '~/components/ui/Tooltip'
import { GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 气泡打开之后的样子。触发器一律是 KunButton (重建之后的 PopoverTrigger 认的就是它)。
// 只截鼠标点开 (click, 焦点进到气泡本身): v2 的 PopoverTrigger 不认 KunButton, 回车在它上面被处理两次,
// 开了又关, 参考树上拍不出键盘打开的样子
const noop = () => {}

// components/search/Option.tsx 的搜索选项 (bottom-end, 三个勾选框取 store/searchStore.ts 的默认值)。
// 触发器的读屏名是浮层批补上的 (所有者裁定), 不影响外观
const searchOption = (
  <div className="flex justify-end">
    <Popover placement="bottom-end">
      <PopoverTrigger>
        <KunButton
          isIconOnly
          variant="flat"
          color="primary"
          aria-label="搜索选项"
        >
          <Settings className="w-5 h-5" />
        </KunButton>
      </PopoverTrigger>
      <PopoverContent>
        <div className="flex flex-col flex-wrap gap-3 p-3">
          <Checkbox isSelected={false} onValueChange={noop}>
            包含简介
          </Checkbox>
          <Checkbox isSelected onValueChange={noop}>
            包含别名
          </Checkbox>
          <Checkbox isSelected={false} onValueChange={noop}>
            包含标签
          </Checkbox>
        </div>
      </PopoverContent>
    </Popover>
  </div>
)

// components/kun/milkdown/plugins/components/link/LinkInsertButton.tsx (bottom, offset 10, 带标题的小表单)。
// 触发器里套着「插入链接」的提示: 鼠标移上去时它出现、按下时收起, 截图时已经卸载
const linkInsert = (
  <div className="flex justify-center">
    <Popover placement="bottom" offset={10}>
      <PopoverTrigger>
        <KunButton isIconOnly variant="light" aria-label="插入链接">
          <Tooltip content="插入链接" offset={16}>
            <Link2 className="size-6" />
          </Tooltip>
        </KunButton>
      </PopoverTrigger>
      <PopoverContent className="w-[280px]">
        {(titleProps) => (
          <div className="w-full px-1 py-2">
            <p className="font-bold text-sm text-foreground" {...titleProps}>
              输入链接信息
            </p>
            <div className="flex flex-col w-full gap-2 mt-2">
              <Input
                value=""
                onChange={noop}
                label="链接文本"
                placeholder="显示的文本"
                size="sm"
                variant="bordered"
              />
              <Input
                value=""
                onChange={noop}
                label="链接 URL"
                placeholder="https://example.com"
                size="sm"
                variant="bordered"
              />
            </div>
            <KunButton
              variant="flat"
              color="primary"
              onPress={noop}
              className="w-full mt-2"
              isDisabled
            >
              确定插入
            </KunButton>
          </div>
        )}
      </PopoverContent>
    </Popover>
  </div>
)

const cases: GalleryCase[] = [
  {
    id: 'search-options-bottom-end',
    node: searchOption,
    width: 240,
    height: 232,
    states: ['click'],
    // 气泡在进场动画途中量位置: 停稳之后重新定位一次再截 (Cells.tsx 的 remeasure)
    remeasure: true
  },
  {
    id: 'link-insert-form-bottom',
    node: linkInsert,
    width: 320,
    height: 312,
    states: ['click'],
    remeasure: true
  }
]

const GROUPS: readonly GalleryGroup[] = [
  { key: 'open', title: 'Popover (打开之后)', cases }
]

export const PopoverFamily = () => (
  <GalleryCells family="popover" groups={GROUPS} />
)
