'use client'

import { useMemo, useEffect, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalFooter
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { SUPPORTED_LANGUAGE_MAP } from '~/constants/resource'
import { kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { aliasKey } from '~/utils/term/normalize'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { KunListInput } from '~/components/kun/form/KunListInput'
import { KunMultiSelect } from '~/components/ui/Select'
import type * as z from 'zod'
import type {
  createCompanySchema,
  updateCompanySchema
} from '~/validations/company'
import type { Company, CompanyDetail } from '~/types/api/company'
import type { KunSelectOption } from '~/components/ui/Select'
import type { FC } from 'react'

type Condition<T, X, Y> = T extends 'create' ? X : Y

type createFormData = z.infer<typeof createCompanySchema>
type updateFormData = z.infer<typeof updateCompanySchema>
type FormData<T> = Condition<T, createFormData, updateFormData>

interface Props {
  type: 'create' | 'edit'
  isOpen: boolean
  onClose: () => void
  onSuccess: <T>(company: Condition<T, Company, CompanyDetail>) => void
  company?: CompanyDetail
}

const languages: KunSelectOption<string>[] = Object.entries(
  SUPPORTED_LANGUAGE_MAP
).map(([value, label]) => ({ value, label }))

export const CompanyFormModal: FC<Props> = ({
  type,
  isOpen,
  onClose,
  onSuccess,
  company
}) => {
  const isEdit = type === 'edit'

  const [isSubmitting, startSubmit] = useTransition()

  const formDefaultValue = useMemo(() => {
    const defaultValue = {
      name: isEdit ? (company?.name ?? '') : '',
      introduction: isEdit ? (company?.introduction ?? '') : '',
      alias: isEdit ? (company?.alias ?? []) : [],
      primary_language: isEdit ? (company?.primary_language ?? []) : [],
      official_website: isEdit ? (company?.official_website ?? []) : [],
      parent_brand: isEdit ? (company?.parent_brand ?? []) : []
    } as FormData<typeof type>

    if (isEdit && company) {
      ;(defaultValue as updateFormData).companyId = company.id
    }

    return defaultValue
  }, [isEdit, company])

  const { register, watch, setValue, reset } = useForm<FormData<typeof type>>({
    defaultValues: formDefaultValue
  })

  useEffect(() => {
    if (isEdit && isOpen) {
      reset({
        companyId: company?.id ?? 0,
        name: company?.name ?? '',
        introduction: company?.introduction ?? '',
        alias: company?.alias ?? [],
        primary_language: company?.primary_language ?? [],
        official_website: company?.official_website ?? [],
        parent_brand: company?.parent_brand ?? []
      })
    }
  }, [isOpen, company, reset, isEdit])

  const updateCompany = async (
    companyId: number
  ): Promise<KunResponse<CompanyDetail>> => {
    const res = await kunFetchPut('/company', {
      ...watch(),
      companyId
    })
    return res
  }

  const createCompany = async (): Promise<KunResponse<Company>> => {
    const res = await kunFetchPost('/company', watch())
    return res
  }

  const handleSubmit = () => {
    startSubmit(async () => {
      try {
        if (isEdit) {
          const companyId = company!.id
          const res = await updateCompany(companyId)
          kunErrorHandler(res, (result) => {
            toast.success('会社信息更新成功')
            onSuccess<typeof type>(result)
            reset()
          })
        } else {
          const res = await createCompany()
          kunErrorHandler(res, (result) => {
            toast.success('会社创建成功')
            onSuccess<typeof type>(result)
            reset()
          })
        }
      } catch (err) {
        errorReporter(err)
      }
    })
  }

  const handleClose = () => {
    reset()
    onClose()
  }

  return (
    <Modal
      size="2xl"
      scrollBehavior="inside"
      isOpen={isOpen}
      onClose={handleClose}
      isDismissable={false}
      isKeyboardDismissDisabled={true}
    >
      <ModalContent>
        <KunForm
          className="contents"
          isPending={isSubmitting}
          onSubmit={handleSubmit}
        >
          <ModalHeader>{isEdit ? '编辑会社信息' : '创建新会社'}</ModalHeader>
          <ModalBody>
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  {...register('name')}
                  label="会社名"
                  placeholder="输入会社名"
                />

                <KunMultiSelect
                  label="主要语言"
                  placeholder="请选择主要语言"
                  options={languages}
                  values={watch().primary_language}
                  onValuesChange={(next) => {
                    setValue('primary_language', next)
                  }}
                />
              </div>

              <Textarea
                {...register('introduction')}
                label="会社简介"
                placeholder="输入会社简介"
              />

              <KunListInput
                label="别名"
                placeholder="可以按回车添加别名"
                values={watch().alias}
                onChange={(next) => setValue('alias', next)}
                normalize={aliasKey}
                duplicateMessage="该会社别名已存在，请更换"
                buttonVariant="flat"
              />

              <KunListInput
                label="官网站点"
                placeholder="可以按回车添加官网站点"
                values={watch().official_website}
                onChange={(next) => setValue('official_website', next)}
                duplicateMessage="该站点地址已存在，请更换"
                buttonVariant="flat"
              />

              <KunListInput
                label="母公司"
                placeholder="可以按回车添加母公司"
                values={watch().parent_brand}
                onChange={(next) => setValue('parent_brand', next)}
                normalize={aliasKey}
                duplicateMessage="该母公司已存在，请更换"
                buttonVariant="flat"
              />
            </div>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={handleClose}>
              取消
            </KunButton>
            <KunSubmitButton color="primary">
              {isEdit ? '保存' : '创建'}
            </KunSubmitButton>
          </ModalFooter>
        </KunForm>
      </ModalContent>
    </Modal>
  )
}
