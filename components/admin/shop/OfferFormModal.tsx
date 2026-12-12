'use client'

import { useState } from 'react'
import { Controller, useWatch } from 'react-hook-form'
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
import { KunSelect } from '~/components/ui/Select'
import { Switch } from '~/components/ui/Switch'
import { Textarea } from '~/components/ui/Textarea'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { useKunZodForm } from '~/components/kun/form/useKunZodForm'
import {
  SHOP_LIMIT_PERIOD_LABEL,
  SHOP_LIMIT_PERIODS,
  SHOP_LIMITS
} from '~/constants/shop'
import { kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import {
  EMPTY_SHOP_OFFER_DRAFT,
  diffShopOffer,
  isShopOfferLimited,
  shopOfferFormSchema,
  shopOfferToDraft,
  toShopOfferCreateBody
} from './changes'
import type { KunSelectOption } from '~/components/ui/Select'
import type { ShopLimitPeriod } from '~/constants/shop'
import type { AdminShopOffer } from '~/types/api/shop'
import type { ShopOfferFormValues } from './changes'

const LIMIT_PERIOD_OPTIONS: KunSelectOption<ShopLimitPeriod>[] =
  SHOP_LIMIT_PERIODS.map((period) => ({
    value: period,
    label: SHOP_LIMIT_PERIOD_LABEL[period]
  }))

interface Props {
  isOpen: boolean
  // null 为新建
  offer: AdminShopOffer | null
  onClose: () => void
  onCreated: (offer: AdminShopOffer) => void
  onUpdated: (offer: AdminShopOffer) => void
}

export const OfferFormModal = ({
  isOpen,
  offer,
  onClose,
  onCreated,
  onUpdated
}: Props) => {
  // 在途记在弹窗外面 (弹窗一关, 里面的表单连同 KunForm 自己的单飞就卸载了), 并且在途期间不让关:
  // 否则关掉后打开的下一个弹窗会被这次请求成功后的关闭一并关掉, 填了一半的修改就丢了
  const [saving, setSaving] = useState(false)

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!saving) {
          onClose()
        }
      }}
      isDismissable={!saving}
      isKeyboardDismissDisabled={saving}
      size="2xl"
      scrollBehavior="inside"
    >
      {/* 写在 Modal 与 ModalContent 之间: 每次打开重新挂载, 表单从这一次的商品初始化 */}
      <OfferForm
        offer={offer}
        saving={saving}
        onSavingChange={setSaving}
        onClose={onClose}
        onCreated={onCreated}
        onUpdated={onUpdated}
      />
    </Modal>
  )
}

interface OfferFormProps extends Omit<Props, 'isOpen'> {
  saving: boolean
  onSavingChange: (saving: boolean) => void
}

const OfferForm = ({
  offer,
  saving,
  onSavingChange,
  onClose,
  onCreated,
  onUpdated
}: OfferFormProps) => {
  const { form, submit, errorOf } = useKunZodForm(shopOfferFormSchema, {
    inline: ['title', 'description', 'price', 'limitQuantity', 'limitPeriod'],
    defaultValues: offer ? shopOfferToDraft(offer) : EMPTY_SHOP_OFFER_DRAFT
  })
  const { control } = form
  const limited = isShopOfferLimited(
    useWatch({ control, name: 'limitQuantity' })
  )
  const descriptionLength = useWatch({ control, name: 'description' }).length

  const create = async (values: ShopOfferFormValues) => {
    onSavingChange(true)
    try {
      const res = await kunFetchPost(
        '/admin/shop/offer',
        toShopOfferCreateBody(values)
      )
      kunErrorHandler(res, (created) => {
        toast.success(`已创建「${created.title}」`)
        onCreated(created)
        onClose()
      })
    } finally {
      onSavingChange(false)
    }
  }

  // 只发与打开弹窗时这一行不同的键 (合并契约), 什么都没改就不发请求
  const update = async (base: AdminShopOffer, values: ShopOfferFormValues) => {
    const changes = diffShopOffer(base, values)
    if (!changes) {
      toast('没有需要保存的修改')
      onClose()
      return
    }
    onSavingChange(true)
    try {
      const res = await kunFetchPut('/admin/shop/offer', changes)
      kunErrorHandler(res, (updated) => {
        toast.success(`已保存「${updated.title}」`)
        onUpdated(updated)
        onClose()
      })
    } finally {
      onSavingChange(false)
    }
  }

  const handleSave = (values: ShopOfferFormValues) =>
    offer ? update(offer, values) : create(values)

  return (
    <ModalContent>
      <KunForm
        className="contents"
        isPending={saving}
        onSubmit={submit(handleSave)}
      >
        <ModalHeader>{offer ? '编辑商品' : '新建商品'}</ModalHeader>
        <ModalBody className="gap-4">
          <Controller
            name="title"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                label="商品名称"
                placeholder="例如 Steam 10 元礼品卡"
                description={`最多 ${SHOP_LIMITS.titleMax} 个字符`}
                isRequired
                {...errorOf('title')}
              />
            )}
          />

          <div className="space-y-1">
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <Textarea
                  {...field}
                  label="商品说明 (纯文本, 可选)"
                  placeholder="面值、使用方式、兑换地址等, 会显示在商品卡片上"
                  minRows={3}
                  maxRows={8}
                  {...errorOf('description')}
                />
              )}
            />
            <p
              className={`text-right text-xs tabular-nums ${
                descriptionLength > SHOP_LIMITS.descriptionMax
                  ? 'text-danger'
                  : 'text-default-400'
              }`}
            >
              {descriptionLength} / {SHOP_LIMITS.descriptionMax}
            </p>
          </div>

          {/* items-start: 选择框的 base 是 justify-end, 被拉伸到行高时会沉到底部, 与带说明文字的输入框错开 */}
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
            <Controller
              name="price"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  inputMode="numeric"
                  label="价格"
                  placeholder="例如 500"
                  description={`1～${SHOP_LIMITS.priceMax} 的整数`}
                  endContent={
                    <span className="shrink-0 text-sm text-default-400">
                      萌萌点
                    </span>
                  }
                  isRequired
                  {...errorOf('price')}
                />
              )}
            />
            <Controller
              name="limitQuantity"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  inputMode="numeric"
                  label="限购数量"
                  placeholder="0"
                  description={`0 为不限购, 最多 ${SHOP_LIMITS.limitQuantityMax}`}
                  {...errorOf('limitQuantity')}
                />
              )}
            />
            <Controller
              name="limitPeriod"
              control={control}
              render={({ field }) => (
                <KunSelect
                  label="限购周期"
                  options={LIMIT_PERIOD_OPTIONS}
                  value={field.value}
                  onValueChange={field.onChange}
                  isDisabled={!limited}
                  {...errorOf('limitPeriod')}
                />
              )}
            />
          </div>
          <p className="-mt-2 text-xs leading-5 text-default-500">
            {limited
              ? '每人限购: 每个用户累计最多买这么多; 每月限购: 按站点时间 (UTC+8) 每月 1 日重新计数。'
              : '不限购时限购周期不生效。'}
          </p>

          <div className="space-y-1">
            <Controller
              name="onSale"
              control={control}
              render={({ field }) => (
                <Switch isSelected={field.value} onValueChange={field.onChange}>
                  上架
                </Switch>
              )}
            />
            <p className="text-xs leading-5 text-default-500">
              上架后商品出现在商店页、可以购买。没有可卖的兑换码时前台显示已售罄,
              建议先导入兑换码再上架。
            </p>
          </div>
        </ModalBody>
        <ModalFooter>
          <KunButton variant="light" isDisabled={saving} onPress={onClose}>
            取消
          </KunButton>
          <KunSubmitButton color="primary">
            {offer ? '保存' : '创建'}
          </KunSubmitButton>
        </ModalFooter>
      </KunForm>
    </ModalContent>
  )
}
