'use client'

import { KeyRound, LockKeyhole, Mail, Search, ShieldCheck } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import { Textarea } from '~/components/ui/Textarea'
import { GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup, GalleryState } from '../_gallery/Cells'

// 输入框的 press 即鼠标点进去 (鼠标聚焦), 与 Tab 进去的 focus-visible 是两种状态
const FIELD_STATES: readonly GalleryState[] = ['hover', 'press', 'focus']
const READONLY_STATES: readonly GalleryState[] = ['hover', 'focus']
const DISABLED_STATES: readonly GalleryState[] = ['hover']

// 所有值都用 defaultValue (非受控): 格子里不需要 state, 渲染结果只由 props 决定
const inside: GalleryCase[] = [
  { id: 'label-only', node: <Input label="用户名" /> },
  { id: 'label-value', node: <Input label="用户名" defaultValue="鲲" /> },
  {
    id: 'label-placeholder',
    node: <Input label="标签名称" placeholder="输入标签名称" />
  },
  {
    id: 'required-placeholder',
    node: (
      <Input
        isRequired
        label="模型型号"
        placeholder="请填写 AI 翻译使用的模型型号, 例如 DeepSeek-V3"
      />
    )
  },
  {
    id: 'invalid-placeholder',
    node: (
      <Input
        errorMessage="资源名称最多 300 个字符"
        isInvalid
        label="资源名称"
        placeholder="请填写您的资源名称, 例如 DeepSeek V3 翻译补丁"
      />
    )
  },
  {
    id: 'invalid-required-value',
    node: (
      <Input
        defaultValue="1.0 TB"
        errorMessage="请输入正确的资源大小"
        isInvalid
        isRequired
        label="大小 (MB 或 GB)"
      />
    )
  },
  {
    id: 'description',
    node: (
      <Input
        autoComplete="new-password"
        description="留空则不修改该用户密码"
        label="新密码"
      />
    )
  },
  {
    id: 'description-value',
    node: <Input defaultValue="520" description="将调整 +20" label="萌萌点" />
  },
  {
    id: 'max-w-xs-description',
    node: (
      <Input
        className="max-w-xs"
        description="格式: YYYY-MM-DD (例如 2019-10-07)"
        label="发售日期"
        placeholder="请输入游戏的发售日期"
      />
    )
  },
  {
    id: 'start-mail-size4',
    node: (
      <Input
        autoComplete="email"
        label="邮箱"
        placeholder="请输入您的邮箱"
        startContent={<Mail className="size-4 text-default-400" />}
      />
    )
  },
  {
    id: 'start-lock-value',
    node: (
      <Input
        defaultValue="kunkunkun"
        label="新密码"
        placeholder="请输入新密码"
        startContent={<LockKeyhole className="size-4 text-default-400" />}
        type="password"
      />
    )
  },
  {
    id: 'start-text-2xl',
    node: (
      <Input
        label="新邮箱"
        placeholder="请输入您的新邮箱"
        startContent={
          <Mail className="text-2xl pointer-events-none shrink-0 text-default-400" />
        }
        type="email"
      />
    )
  },
  {
    id: 'start-end-send-code',
    node: (
      <Input
        inputMode="numeric"
        label="新邮箱验证码"
        placeholder="输入邮箱验证码"
        startContent={
          <KeyRound className="text-2xl pointer-events-none shrink-0 text-default-400" />
        }
        endContent={
          <KunButton size="sm" spinner={null} variant="light">
            发送验证码
          </KunButton>
        }
      />
    )
  },
  {
    id: 'required-shield',
    node: (
      <Input
        inputMode="numeric"
        isRequired
        label="2FA 验证码"
        maxLength={6}
        startContent={
          <ShieldCheck className="text-2xl pointer-events-none shrink-0 text-default-400" />
        }
      />
    )
  },
  {
    id: 'end-unit-number',
    node: (
      <Input
        defaultValue="5"
        endContent={
          <div className="flex items-center pointer-events-none">
            <span className="text-default-500 text-sm">秒</span>
          </div>
        }
        type="number"
      />
    )
  },
  {
    id: 'sm-number-placeholder',
    node: (
      <Input
        label="最低评分人数（仅评分排序生效）"
        min={0}
        placeholder="3"
        size="sm"
        type="number"
      />
    )
  }
].map((item) => ({ width: 300, states: FIELD_STATES, ...item }))

const insideFixed: GalleryCase[] = [
  {
    id: 'readonly',
    states: READONLY_STATES,
    node: <Input defaultValue="1" isReadOnly label="用户 ID" />
  },
  {
    id: 'readonly-description-button',
    states: READONLY_STATES,
    node: (
      <Input
        defaultValue="3"
        description="保存后清零 (现为 3 张)"
        endContent={
          <KunButton size="sm" variant="flat">
            清零
          </KunButton>
        }
        isReadOnly
        label="今日已用图片"
      />
    )
  },
  {
    id: 'disabled-value',
    states: DISABLED_STATES,
    node: <Input defaultValue="kun@example.com" isDisabled label="邮箱" />
  },
  {
    id: 'disabled-bg-300',
    states: DISABLED_STATES,
    node: (
      <Input
        classNames={{ inputWrapper: 'bg-default-300' }}
        isDisabled
        label="资源链接"
        placeholder="上传文件后自动生成链接"
      />
    )
  },
  {
    id: 'disabled-sm-number',
    states: DISABLED_STATES,
    node: (
      <Input
        isDisabled
        label="最低评分人数（仅评分排序生效）"
        placeholder="3"
        size="sm"
        type="number"
      />
    )
  }
].map((item) => ({ width: 300, ...item }))

const bordered: GalleryCase[] = [
  {
    id: 'required',
    node: (
      <Input isRequired label="用户名或邮箱" type="text" variant="bordered" />
    )
  },
  {
    id: 'required-value-mb4',
    node: (
      <Input
        className="mb-4"
        defaultValue="kun"
        isRequired
        label="用户名或邮箱"
        type="text"
        variant="bordered"
      />
    )
  },
  {
    id: 'password-value',
    node: (
      <Input
        defaultValue="kunkunkun"
        isRequired
        label="密码"
        type="password"
        variant="bordered"
      />
    )
  },
  {
    id: 'otp-send-code',
    node: (
      <Input
        endContent={
          <KunButton size="sm" spinner={null} variant="light">
            发送验证码
          </KunButton>
        }
        inputMode="numeric"
        isRequired
        label="验证码"
        variant="bordered"
      />
    )
  },
  {
    id: 'email-flex-row',
    node: (
      <div className="flex items-center gap-2">
        <Input
          className="flex-1 min-w-0"
          isRequired
          label="邮箱"
          variant="bordered"
        />
        <span className="text-default-500">@</span>
      </div>
    )
  },
  {
    id: 'sm-label-placeholder',
    node: (
      <Input
        label="链接文本"
        placeholder="显示的文本"
        size="sm"
        variant="bordered"
      />
    )
  },
  {
    id: 'sm-label-value',
    node: (
      <Input
        defaultValue="https://example.com/video.mp4"
        label="链接 URL"
        size="sm"
        variant="bordered"
      />
    )
  }
].map((item) => ({ width: 300, states: FIELD_STATES, ...item }))

const underlined: GalleryCase[] = [
  {
    id: 'outside-placeholder',
    node: (
      <Input
        labelPlacement="outside"
        placeholder="请输入 VNDB ID, 例如 v19658"
        variant="underlined"
      />
    )
  },
  {
    id: 'outside-value',
    node: (
      <Input
        defaultValue="v19658"
        labelPlacement="outside"
        placeholder="请输入 VNDB ID, 例如 v19658"
        variant="underlined"
      />
    )
  },
  {
    id: 'outside-invalid',
    node: (
      <Input
        errorMessage="VNDB ID 需要以 v 开头"
        isInvalid
        labelPlacement="outside"
        placeholder="请输入 VNDB ID, 例如 v19658"
        variant="underlined"
      />
    )
  },
  {
    id: 'outside-required-invalid-mb4',
    node: (
      <Input
        className="mb-4"
        errorMessage="游戏名称不能为空"
        isInvalid
        isRequired
        labelPlacement="outside"
        placeholder="输入游戏名称, 这会作为游戏的标题"
        variant="underlined"
      />
    )
  },
  {
    id: 'outside-label-flex-1',
    node: (
      <div className="flex items-end gap-2">
        <Input
          className="flex-1"
          label="别名"
          labelPlacement="outside"
          placeholder="输入后按回车添加"
        />
      </div>
    )
  },
  {
    id: 'outside-label-invalid',
    node: (
      <Input
        className="flex-1"
        errorMessage="已经存在这个别名"
        isInvalid
        label="别名"
        labelPlacement="outside"
        placeholder="输入后按回车添加"
      />
    )
  }
].map((item) => ({ width: 300, states: FIELD_STATES, ...item }))

const bare: GalleryCase[] = [
  {
    id: 'search-clearable',
    width: 360,
    node: (
      <Input
        fullWidth
        isClearable
        maxLength={300}
        placeholder="输入 Galgame 名搜索 Galgame"
        startContent={<Search className="text-default-300" size={20} />}
      />
    )
  },
  {
    id: 'search-clearable-value',
    width: 360,
    node: (
      <Input
        defaultValue="星之梦"
        fullWidth
        isClearable
        maxLength={300}
        placeholder="输入 Galgame 名搜索 Galgame"
        startContent={<Search className="text-default-300" size={20} />}
      />
    )
  },
  {
    id: 'search-size4-clearable-value',
    node: (
      <Input
        defaultValue="纯爱"
        isClearable
        placeholder="输入标签名称"
        startContent={<Search className="size-4 text-default-400" />}
      />
    )
  },
  {
    id: 'search-end-icon-button',
    width: 360,
    node: (
      <Input
        endContent={
          <KunButton aria-label="搜索 Galgame" isIconOnly variant="light">
            <Search />
          </KunButton>
        }
        placeholder="可以用空格分隔您的搜索关键字"
      />
    )
  },
  {
    id: 'placeholder-full',
    node: <Input fullWidth placeholder="输入黑名单模式" />
  },
  {
    id: 'otp-centered',
    node: (
      <Input
        className="text-lg tracking-widest text-center"
        defaultValue="123456"
        inputMode="numeric"
        maxLength={6}
        placeholder="6 位验证码"
      />
    )
  },
  {
    id: 'pagination-w20',
    width: 200,
    node: (
      <div className="flex items-center min-w-[90px] justify-center px-2">
        <Input
          className="w-20"
          defaultValue="3"
          max={12}
          min={1}
          type="number"
        />{' '}
        / 12
      </div>
    )
  }
].map((item) => ({ width: 300, states: FIELD_STATES, ...item }))

const INPUT_GROUPS: readonly GalleryGroup[] = [
  { key: 'inside', title: 'flat / 标签在框内', cases: inside },
  { key: 'fixed', title: '只读与禁用', cases: insideFixed },
  { key: 'bordered', title: 'variant="bordered"', cases: bordered },
  { key: 'outside', title: 'labelPlacement="outside"', cases: underlined },
  { key: 'bare', title: '没有 label', cases: bare }
]

const textareas: GalleryCase[] = [
  {
    id: 'required-label-placeholder',
    node: (
      <Textarea
        isRequired
        label="拒绝原因"
        placeholder="请填写拒绝该资源发布的具体原因，将会通知到上传用户..."
      />
    )
  },
  {
    id: 'label-placeholder',
    node: <Textarea label="标签简介" placeholder="输入标签简介" />
  },
  {
    id: 'label-value',
    node: <Textarea defaultValue="Galgame 爱好者" label="签名" />
  },
  {
    id: 'min2-max8-label',
    node: (
      <Textarea
        label="反馈回复内容 (可选)"
        maxRows={8}
        minRows={2}
        placeholder="点击确定会通知用户该反馈已被处理"
      />
    )
  },
  {
    id: 'min2-max8-value',
    node: (
      <Textarea
        defaultValue={'第一行评论\n第二行评论\n第三行评论'}
        maxRows={8}
        minRows={2}
      />
    )
  },
  {
    id: 'min4-label',
    node: <Textarea label="内容" minRows={4} placeholder="请输入您的内容" />
  },
  {
    id: 'min3-w-full',
    node: (
      <Textarea
        className="w-full"
        minRows={3}
        placeholder="批量添加标签, 每个标签需要使用英语逗号 ( , ) 分隔"
      />
    )
  },
  {
    id: 'chat-min1-max5',
    node: (
      <Textarea
        classNames={{ inputWrapper: 'bg-default-100' }}
        maxRows={5}
        minRows={1}
        placeholder="输入消息... (按 Enter 发送，Ctrl+Enter 换行)"
      />
    )
  },
  {
    id: 'invalid',
    node: (
      <Textarea
        defaultValue="签名"
        errorMessage="签名最多 107 个字符"
        isInvalid
        label="签名"
      />
    )
  },
  {
    id: 'max10-label',
    node: <Textarea label="简评" maxRows={10} placeholder="最多 1314 字" />
  },
  {
    id: 'long-label-required',
    node: (
      <Textarea
        isRequired
        label="游戏 星之梦 ～planetarian～ 的反馈"
        placeholder="请填写反馈内容 (游戏错误, 资源失效, 游戏介绍错误等等, 请尽可能详细并指明具体的位置)"
      />
    )
  }
].map((item) => ({ width: 320, states: FIELD_STATES, ...item }))

const TEXTAREA_GROUPS: readonly GalleryGroup[] = [
  { key: 'textarea', title: 'Textarea', cases: textareas }
]

export const InputFamily = () => (
  <GalleryCells family="input" groups={INPUT_GROUPS} />
)

export const TextareaFamily = () => (
  <GalleryCells family="textarea" groups={TEXTAREA_GROUPS} />
)
