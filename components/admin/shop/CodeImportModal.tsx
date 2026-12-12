'use client'

import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { kunAnnounce } from '~/components/kun/toast/announcement'
import { SHOP_LIMITS } from '~/constants/shop'
import { kunFetchPost } from '~/utils/kunFetch'
import { parseShopCodeLines } from '~/utils/shop/codeLines'
import {
  countShopCodeLines,
  describeShopCodeImport,
  isPastShopCodeExpiry,
  shopCodeExpiryError,
  toShopCodeExpiresOn
} from './changes'
import type { AdminShopOffer } from '~/types/api/shop'

interface Props {
  isOpen: boolean
  offer: AdminShopOffer | null
  onClose: () => void
  // 导入成功 (至少新增了一个) 之后, 由列表刷新这个商品的码计数
  onImported: (offerId: number) => void
}

export const CodeImportModal = ({
  isOpen,
  offer,
  onClose,
  onImported
}: Props) => {
  // 在途记在弹窗外面, 并且在途期间不让关: 失败时要把错误显示在还开着的输入框旁边, 文本留着改
  const [importing, setImporting] = useState(false)

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!importing) {
          onClose()
        }
      }}
      isDismissable={!importing}
      isKeyboardDismissDisabled={importing}
      size="2xl"
      scrollBehavior="inside"
    >
      {/* 写在 Modal 与 ModalContent 之间: 每次打开重新挂载, 上一次粘贴的码不会留到下一个商品上 */}
      {offer && (
        <CodeImportForm
          offer={offer}
          importing={importing}
          onImportingChange={setImporting}
          onClose={onClose}
          onImported={onImported}
        />
      )}
    </Modal>
  )
}

interface CodeImportFormProps {
  offer: AdminShopOffer
  importing: boolean
  onImportingChange: (importing: boolean) => void
  onClose: () => void
  onImported: (offerId: number) => void
}

const CodeImportForm = ({
  offer,
  importing,
  onImportingChange,
  onClose,
  onImported
}: CodeImportFormProps) => {
  const [text, setText] = useState('')
  const [expiresOn, setExpiresOn] = useState('')
  const [expiryPast, setExpiryPast] = useState(false)
  // 逐行校验的错误 (与服务端同一个解析函数) 与有效期的错误, 各自显示在输入框下面
  const [codeError, setCodeError] = useState<string | null>(null)
  const [expiryError, setExpiryError] = useState<string | null>(null)
  // 请求的结果: 服务端或网络的错误, 以及一个都没新增的提醒。弹窗不关, 文本留着
  const [outcome, setOutcome] = useState<{
    tone: 'danger' | 'warning'
    message: string
  } | null>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const expiryRef = useRef<HTMLInputElement>(null)

  const lineCount = countShopCodeLines(text)
  const overLimit = lineCount > SHOP_LIMITS.importLinesMax

  const handleTextChange = (value: string) => {
    setText(value)
    setOutcome(null)
    // 报过错之后边改边复核, 改好了错误就消失
    if (codeError) {
      const parsed = parseShopCodeLines(value)
      setCodeError(parsed.ok ? null : parsed.message)
    }
  }

  const handleExpiryChange = (value: string) => {
    setExpiresOn(value)
    setOutcome(null)
    setExpiryPast(isPastShopCodeExpiry(value, new Date()))
    if (expiryError) {
      setExpiryError(shopCodeExpiryError(value))
    }
  }

  const handleImport = async () => {
    setOutcome(null)
    const parsed = parseShopCodeLines(text)
    const dateError = shopCodeExpiryError(expiresOn)
    setCodeError(parsed.ok ? null : parsed.message)
    setExpiryError(dateError)
    if (!parsed.ok) {
      textRef.current?.focus()
      return
    }
    if (dateError) {
      expiryRef.current?.focus()
      return
    }

    onImportingChange(true)
    try {
      const res = await kunFetchPost('/admin/shop/code', {
        offerId: offer.id,
        text,
        expiresOn: toShopCodeExpiresOn(expiresOn)
      })
      if (typeof res === 'string') {
        // 错误文案只有行号与原因, 不含码本身
        setOutcome({ tone: 'danger', message: res })
        kunAnnounce(res, 'assertive')
        return
      }
      const result = describeShopCodeImport(res)
      if (!result.ok) {
        setOutcome({ tone: 'warning', message: result.message })
        kunAnnounce(result.message, 'assertive')
        return
      }
      toast.success(result.message)
      onImported(offer.id)
      onClose()
    } finally {
      onImportingChange(false)
    }
  }

  return (
    <ModalContent>
      <KunForm
        className="contents"
        isPending={importing}
        onSubmit={handleImport}
      >
        <ModalHeader className="flex flex-col gap-1">
          <span>导入兑换码</span>
          <span className="break-words text-sm font-normal text-default-500">
            {offer.title} · 现有可卖 {offer.codes.available} 个
          </span>
        </ModalHeader>
        <ModalBody className="gap-4">
          <div className="space-y-1">
            <Textarea
              ref={textRef}
              classNames={{ inputWrapper: 'font-mono' }}
              label="兑换码 (每行一个)"
              placeholder={'AAAA-BBBB-CCCC\nDDDD-EEEE-FFFF'}
              value={text}
              onValueChange={handleTextChange}
              minRows={8}
              maxRows={16}
              isRequired
              isInvalid={codeError !== null}
              errorMessage={codeError ?? undefined}
            />
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs leading-5 text-default-500">
              <span>
                首尾空白与空行会被忽略, 重复的码只导入一次, 已导入过的码
                (含别的商品的) 会被跳过
              </span>
              <span
                className={`tabular-nums ${overLimit ? 'font-medium text-danger' : ''}`}
              >
                {lineCount} / {SHOP_LIMITS.importLinesMax} 行
              </span>
            </div>
          </div>

          <Input
            ref={expiryRef}
            label="有效期至 (YYYY-MM-DD, 可选)"
            placeholder="例如 2027-01-31"
            value={expiresOn}
            onValueChange={handleExpiryChange}
            isInvalid={expiryError !== null}
            errorMessage={expiryError ?? undefined}
            description={
              expiryPast ? (
                <span className="text-warning-600 dark:text-warning">
                  这一天已经过完, 这样导入的码会直接算作已过期, 不会卖出
                </span>
              ) : (
                '按 YYYY-MM-DD 填写最后有效的一天, 按站点时间 (UTC+8) 到当天结束; 不填为长期有效, 这一批码共用这个有效期'
              )
            }
          />

          {outcome && (
            <p
              className={`rounded-lg px-3 py-2 text-sm leading-6 ${
                outcome.tone === 'danger'
                  ? 'bg-danger-50 text-danger-600 dark:bg-danger/10 dark:text-danger'
                  : 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400'
              }`}
            >
              {outcome.message}
            </p>
          )}
        </ModalBody>
        <ModalFooter>
          <KunButton variant="light" isDisabled={importing} onPress={onClose}>
            {outcome?.tone === 'warning' ? '关闭' : '取消'}
          </KunButton>
          <KunSubmitButton color="primary">导入</KunSubmitButton>
        </ModalFooter>
      </KunForm>
    </ModalContent>
  )
}
