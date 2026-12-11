'use client'

import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import { KunMultiSelect } from '~/components/ui/Select'
import { Textarea } from '~/components/ui/Textarea'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import {
  MODAL_CASE_IDS,
  MODAL_FOCUS_CASES,
  MODAL_FOCUS_KEYS
} from './modalCases'
import type { ComponentProps, ReactNode } from 'react'
import type { KunSelectOption } from '~/components/ui/Select'
import type { ModalCaseId } from './modalCases'

type ModalProps = Omit<ComponentProps<typeof Modal>, 'children'>

const noop = () => {}

// 长内容: 撑出 inside (弹窗内滚动) 与 outside (整页滚动) 两种滚动方式的样子
const LONG = Array.from({ length: 30 }, (_, index) => (
  <p key={index}>
    第 {index + 1} 段。资源简介里写着下载方式、解压码与注意事项,
    内容很长时弹窗要能滚动。
  </p>
))

const cancelConfirm = (confirm = '确定', danger = false) => (
  <ModalFooter>
    <KunButton variant="light" onPress={noop}>
      取消
    </KunButton>
    <KunButton color={danger ? 'danger' : 'primary'} onPress={noop}>
      {confirm}
    </KunButton>
  </ModalFooter>
)

// constants/moderation.ts 的 MODERATION_TEXT_CONTENT_TYPE 与 MODERATION_CONTENT_TYPE_MAP
const BLACKLIST_TYPES: readonly KunSelectOption<string>[] = [
  { value: 'comment', label: '评论' },
  { value: 'rating', label: '评价' },
  { value: 'resource', label: '资源' },
  { value: 'bio', label: '签名' }
]

interface ModalCase {
  props?: ModalProps
  content: ReactNode
  // 要等到、要记录的元素 (shoot.mjs 的 data-subject), 不写时是弹窗。弹窗里展开的下拉另在一个 portal 里
  subject?: string
}

// 每种用法一个条目: props 是 <Modal> 上的属性 (isOpen 与 onClose 由下面统一给), content 是 ModalContent
const CASES: Record<ModalCaseId, ModalCase> = {
  default: {
    content: (
      <ModalContent>
        <ModalHeader>拒绝申诉</ModalHeader>
        <ModalBody>
          <p>
            拒绝申诉将<b>硬删除</b>该评论, 此操作不可撤销。
          </p>
        </ModalBody>
        {cancelConfirm()}
      </ModalContent>
    )
  },
  'center-header-gap1': {
    props: { placement: 'center' },
    content: (
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">编辑评论</ModalHeader>
        <ModalBody>
          <Textarea defaultValue="感谢分享!" maxRows={8} minRows={2} />
        </ModalBody>
        {cancelConfirm('保存')}
      </ModalContent>
    )
  },
  'center-danger-footer': {
    props: { placement: 'center' },
    content: (
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">删除评论</ModalHeader>
        <ModalBody>
          <p>您确定要删除这条评论吗? 该操作不可撤销。</p>
        </ModalBody>
        <ModalFooter>
          <KunButton color="danger" variant="light" onPress={noop}>
            删除
          </KunButton>
          <KunButton color="primary" onPress={noop}>
            取消
          </KunButton>
        </ModalFooter>
      </ModalContent>
    )
  },
  'center-2xl-space-y-4': {
    props: { placement: 'center', size: '2xl' },
    content: (
      <ModalContent>
        <ModalHeader>审核黑名单管理</ModalHeader>
        <ModalBody className="space-y-4">
          <p className="text-sm text-default-500">
            黑名单为子串匹配（忽略大小写与空白），命中即直接拒绝且不消耗模型调用。
          </p>
          <Input fullWidth placeholder="输入黑名单模式" />
        </ModalBody>
        {cancelConfirm('添加')}
      </ModalContent>
    )
  },
  'size-md-form': {
    props: { size: 'md' },
    content: (
      <ModalContent>
        <ModalHeader>关闭两步验证</ModalHeader>
        <ModalBody>
          <Input isRequired label="当前密码" type="password" />
        </ModalBody>
        {cancelConfirm('关闭', true)}
      </ModalContent>
    )
  },
  'size-lg': {
    props: { size: 'lg' },
    content: (
      <ModalContent>
        <ModalHeader>设置两步验证</ModalHeader>
        <ModalBody>
          <div className="space-y-2">
            <h3 className="text-lg font-medium">验证码</h3>
            <Input
              className="text-lg tracking-widest text-center"
              defaultValue="123456"
              maxLength={6}
              placeholder="6 位验证码"
            />
          </div>
        </ModalBody>
        {cancelConfirm('启用')}
      </ModalContent>
    )
  },
  'size-xl-body-gap4': {
    props: { size: 'xl' },
    content: (
      <ModalContent>
        <ModalHeader>应用凭据</ModalHeader>
        <ModalBody className="gap-4 pb-6">
          <div className="space-y-1">
            <p className="text-sm text-default-500">client_id</p>
            <p className="font-mono break-all">kun-oidc-client-0001</p>
          </div>
          <div className="space-y-1">
            <p className="text-sm text-default-500">client_secret</p>
            <p className="font-mono break-all">
              s3cr3t-0123456789abcdef0123456789abcdef
            </p>
          </div>
        </ModalBody>
      </ModalContent>
    )
  },
  'size-2xl': {
    props: { size: '2xl' },
    content: (
      <ModalContent>
        <ModalHeader>删除用户: 鲲</ModalHeader>
        <ModalBody>
          <p>删除用户会删除他发布的全部内容。</p>
        </ModalBody>
        {cancelConfirm('删除', true)}
      </ModalContent>
    )
  },
  'size-2xl-inside-long': {
    props: { scrollBehavior: 'inside', size: '2xl' },
    content: (
      <ModalContent>
        <ModalHeader>新建 OIDC 应用</ModalHeader>
        <ModalBody className="py-4">{LONG}</ModalBody>
        {cancelConfirm('创建')}
      </ModalContent>
    )
  },
  'size-3xl-inside-header-col': {
    props: { scrollBehavior: 'inside', size: '3xl' },
    content: (
      <ModalContent>
        <ModalHeader className="flex-col">
          <h2>裁剪图片</h2>
          <p className="font-medium text-base">拖动选框选择要保留的区域</p>
        </ModalHeader>
        <ModalBody>
          <div
            className="rounded-lg"
            style={{
              height: '16rem',
              backgroundImage: 'linear-gradient(135deg, #93c5fd, #f9a8d4)'
            }}
          />
        </ModalBody>
        {cancelConfirm('裁剪图片')}
      </ModalContent>
    )
  },
  'size-3xl-outside-long': {
    props: {
      isDismissable: false,
      isKeyboardDismissDisabled: true,
      scrollBehavior: 'outside',
      size: '3xl'
    },
    content: (
      <ModalContent>
        <ModalHeader className="flex-col space-y-2">
          <h3 className="text-lg">发布资源</h3>
          <p className="text-sm font-medium text-default-500">
            内容很长时整个页面滚动
          </p>
        </ModalHeader>
        <ModalBody>{LONG}</ModalBody>
        {cancelConfirm('发布')}
      </ModalContent>
    )
  },
  'size-5xl-inside-header-col': {
    props: { scrollBehavior: 'inside', size: '5xl' },
    content: (
      <ModalContent>
        <ModalHeader className="flex-col">
          <h2 className="text-xl">我的收藏</h2>
          <p className="text-sm text-default-500">12 个 Galgame</p>
        </ModalHeader>
        <ModalBody>{LONG}</ModalBody>
      </ModalContent>
    )
  },
  'top-textarea': {
    props: { placement: 'top' },
    content: (
      <ModalContent>
        <ModalHeader>编辑消息</ModalHeader>
        <ModalBody>
          <Textarea defaultValue="你好" maxRows={10} minRows={2} />
        </ModalBody>
        {cancelConfirm('保存')}
      </ModalContent>
    )
  },
  'header-space-y-2': {
    content: (
      <ModalContent>
        <ModalHeader className="flex-col space-y-2">
          <h3 className="text-lg">更改资源链接</h3>
          <p className="text-sm font-medium text-default-500">
            更改后需要重新审核
          </p>
        </ModalHeader>
        <ModalBody className="py-6">
          <Input label="资源链接" placeholder="请输入资源链接" />
        </ModalBody>
        {cancelConfirm('保存')}
      </ModalContent>
    )
  },
  'header-icon-footer-col': {
    props: { placement: 'center' },
    content: (
      <ModalContent>
        <ModalHeader className="flex items-center gap-2">
          <AlertTriangle className="size-5 text-danger" />
          退出其他设备
        </ModalHeader>
        <ModalBody>
          <p>其他设备上的登录会话会全部失效。</p>
        </ModalBody>
        <ModalFooter className="flex-col items-end">
          <div className="space-x-2">
            <KunButton color="danger" variant="light" onPress={noop}>
              确定退出
            </KunButton>
            <KunButton variant="flat" onPress={noop}>
              取消
            </KunButton>
          </div>
        </ModalFooter>
      </ModalContent>
    )
  },
  'center-hide-close-w-fit': {
    props: { hideCloseButton: true, placement: 'center' },
    content: (
      <ModalContent aria-label="人机验证" className="w-fit">
        <ModalBody className="items-center justify-center p-4">
          <KunButton
            variant="bordered"
            radius="lg"
            className="h-[58px] w-[260px] justify-start gap-[15px] border border-default-200 px-3.5 text-[15px] font-medium bg-content1 data-[hovered=true]:!opacity-100 data-[hovered=true]:brightness-[.98] [transition:scale_0.2s,filter_0.2s]!"
            startContent={
              <span className="flex size-[25px] shrink-0 items-center justify-center">
                <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    opacity="0.35"
                  />
                </svg>
              </span>
            }
          >
            我是真人
          </KunButton>
        </ModalBody>
      </ModalContent>
    )
  },
  // components/admin/comment/Container.tsx 的批量删除进行中: 不可关闭、没有关闭按钮, 确认按钮在途
  'center-locked-no-close-pending': {
    props: {
      hideCloseButton: true,
      isDismissable: false,
      isKeyboardDismissDisabled: true,
      placement: 'center'
    },
    content: (
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">批量删除评论</ModalHeader>
        <ModalBody>
          <p>
            您确定要删除已选择的 10 条评论吗? 如果这些评论存在回复,
            相关回复也会一并删除, 该操作不可撤销
          </p>
        </ModalBody>
        <ModalFooter>
          <KunButton variant="light" onPress={noop}>
            停止剩余
          </KunButton>
          <KunButton color="danger" onPress={noop} isPending>
            删除中 3 / 10
          </KunButton>
        </ModalFooter>
      </ModalContent>
    )
  },
  // components/admin/moderation/Container.tsx 的黑名单管理: 弹窗里没有标签的多选, 已选两项;
  // 焦点态把它展开 (见 MODAL_FOCUS_KEYS)
  'center-2xl-multiselect-open': {
    props: { placement: 'center', size: '2xl' },
    subject: '[role="dialog"], [role="listbox"]',
    content: (
      <ModalContent>
        <ModalHeader>审核黑名单管理</ModalHeader>
        <ModalBody className="space-y-4">
          <p className="text-sm text-default-500">
            黑名单为子串匹配（忽略大小写与空白），命中即直接拒绝且不消耗
            Token，请只添加高置信度的违规特征。可选择生效类型，不选则对全部类型生效
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input fullWidth placeholder="输入黑名单模式" />
            <KunMultiSelect
              aria-label="生效类型"
              placeholder="全部类型"
              className="sm:max-w-44"
              options={BLACKLIST_TYPES}
              values={['comment', 'rating']}
              onValuesChange={noop}
            />
            <KunButton color="primary" onPress={noop}>
              添加
            </KunButton>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            <p className="py-4 text-center text-sm text-default-500">
              暂无黑名单模式, 在上方输入高置信度的违规特征,
              或在任务卡片点击「加入黑名单」快速添加
            </p>
          </div>
        </ModalBody>
        <ModalFooter>
          <KunButton variant="light" onPress={noop}>
            关闭
          </KunButton>
        </ModalFooter>
      </ModalContent>
    )
  }
}

const isCaseId = (value: string): value is ModalCaseId =>
  (MODAL_CASE_IDS as readonly string[]).includes(value)

export const ModalFamily = ({ caseId }: { caseId: string | null }) => {
  if (caseId === null || !isCaseId(caseId)) {
    return (
      <main className="gallery-page gallery-index">
        <h1>modal</h1>
        <p>
          {MODAL_CASE_IDS.map((id) => (
            <Link key={id} href={`/modal?case=${id}`}>
              {id}
            </Link>
          ))}
        </p>
      </main>
    )
  }
  const item = CASES[caseId]
  return (
    // 弹窗下面垫一段固定的页面内容: 遮罩的颜色与模糊要盖在东西上才看得出来
    <main
      className="gallery-page"
      data-viewport-case={`modal/${caseId}`}
      data-states={MODAL_FOCUS_CASES.includes(caseId) ? 'focus' : ''}
      data-keys={MODAL_FOCUS_KEYS[caseId]?.join(',')}
      data-subject={item.subject}
    >
      <h1>modal/{caseId}</h1>
      <p>弹窗下面的页面内容。</p>
      <div
        className="mt-4 h-40 rounded-xl"
        style={{ backgroundImage: 'linear-gradient(135deg, #93c5fd, #f9a8d4)' }}
      />
      <Modal {...item.props} isOpen onClose={noop}>
        {item.content}
      </Modal>
    </main>
  )
}
