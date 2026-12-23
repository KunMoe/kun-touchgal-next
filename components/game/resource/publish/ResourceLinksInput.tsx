'use client'

import { useEffect } from 'react'
import { Controller, useFieldArray } from 'react-hook-form'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useShallow } from 'zustand/react/shallow'
import { SUPPORTED_RESOURCE_LINK_MAP, storageTypes } from '~/constants/resource'
import { allowedLinkStorages, defaultLinkStorage } from '~/constants/permission'
import { fetchLinkData, fetchListData } from './fetchAlistSize'
import { parseResourceLink } from '~/utils/resourceLink'
import { FileUploadContainer } from '../upload/FileUploadContainer'
import { KunSelect } from '~/components/ui/Select'
import { useUserStore } from '~/store/userStore'
import {
  discardUpload,
  emptyLink,
  linkView,
  releasesStoredFile,
  switchStorage
} from '../form/linkDraft'
import type { ResourceUploads } from '../form/useResourceUploads'
import type {
  ControlType,
  ErrorType,
  GetValuesType,
  SetValueType,
  TriggerType,
  WatchType
} from '../share'

interface ResourceLinksInputProps {
  control: ControlType
  errors: ErrorType
  getValues: GetValuesType
  setValue: SetValueType
  trigger: TriggerType
  watch: WatchType
  section: string
  uploads: ResourceUploads
}

// 一条链接上可能出现的校验错误, 按请求体的字段名 (见 form/resolver.ts)
type LinkErrors = Partial<
  Record<
    'storage' | 'content' | 'size' | 'code' | 'password' | 'uploadToken',
    { message?: string }
  >
>

export const ResourceLinksInput = ({
  control,
  errors,
  getValues,
  setValue,
  trigger,
  watch,
  section,
  uploads
}: ResourceLinksInputProps) => {
  // 这里只决定显隐与置灰; 执法在服务端, 两边调的是 constants/permission 里的同一组函数
  const subject = useUserStore(
    useShallow((state) => ({ uid: state.user.uid, role: state.user.role }))
  )
  const allowedStorages = allowedLinkStorages(subject, section)
  const defaultStorage = defaultLinkStorage(subject, section)
  const storageOptions = storageTypes.map((type) => ({
    ...type,
    isDisabled: !allowedStorages.includes(type.value)
  }))
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'links'
  })
  const links = watch('links') || []

  useEffect(() => {
    if (!fields.length) {
      append(emptyLink(defaultStorage))
    }
  }, [append, fields.length, defaultStorage])

  // 上传只在它的对象存储链接还在时才算数: 链接被删、换了存储类型、整组链接被换掉
  // (切换分区) 之后, 还在传的那一次就地中止。每次渲染之后都核对, 不列依赖: 表单值是原地
  // 改写的 (换存储类型之后 watch('links') 给的还是同一个数组), 拿它当依赖判断不出变化
  const { uploads: activeUploads, cancel: cancelUpload } = uploads
  useEffect(() => {
    for (const key of Object.keys(activeUploads)) {
      if (!links.some((link) => link.key === key && link.storage === 's3')) {
        cancelUpload(key)
      }
    }
  })

  // 取大小是异步的: 结果按 key 找回链接, 不按发起时的下标
  const handleFetchTouchGalSize = async (key: string) => {
    const currentLink = links.find((link) => link.key === key)
    if (
      !currentLink ||
      currentLink.storage !== 'touchgal' ||
      !currentLink.content ||
      !!currentLink.size ||
      !currentLink.content.includes('pan.touchgal.net/')
    ) {
      return
    }

    toast('正在尝试从 TouchGal Alist 获取文件大小')
    const data = await fetchLinkData(currentLink.content)
    if (data && data.code === 0) {
      let sizeInGB
      if (data.data.source.size > 0) {
        sizeInGB = (data.data.source.size / 1024 ** 3).toFixed(3)
      } else {
        const listSize = await fetchListData(data.data.key)
        sizeInGB = listSize ? (listSize / 1024 ** 3).toFixed(3) : ''
      }
      const index = getValues('links').findIndex(
        (link) => link.key === key && link.storage === 'touchgal'
      )
      if (sizeInGB && index !== -1) {
        setValue(`links.${index}.size`, `${sizeInGB} GB`, {
          shouldValidate: true
        })
        toast.success('获取文件大小成功')
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">资源链接</h3>
          <p className="text-sm text-default-500">
            每条资源链接都拥有独立的存储类型、大小、提取码和解压码
          </p>
        </div>

        <KunButton
          size="sm"
          variant="flat"
          color="primary"
          startContent={<Plus className="size-4" />}
          onPress={() => append(emptyLink(defaultStorage))}
        >
          添加链接
        </KunButton>
      </div>

      {fields.map((field, index) => {
        const link = links[index]
        if (!link) {
          return null
        }
        const view = linkView(link)
        const linkErrors: LinkErrors | undefined = errors.links?.[index]

        return (
          <Card
            key={link.key}
            shadow="none"
            className="border border-default-200 bg-default-50/40 dark:bg-default-100/20"
          >
            <CardBody className="space-y-4">
              <div className="flex items-center justify-between">
                <Chip color="primary" variant="flat" size="sm">
                  链接 #{index + 1}
                </Chip>

                <KunButton
                  isIconOnly
                  size="sm"
                  aria-label={`删除链接 #${index + 1}`}
                  variant="light"
                  color="danger"
                  isDisabled={fields.length === 1}
                  onPress={() => remove(index)}
                >
                  <Trash2 className="size-4" />
                </KunButton>
              </div>

              <KunSelect
                label="存储类型"
                options={storageOptions}
                value={link.storage}
                onValueChange={(storage) => {
                  setValue(`links.${index}`, switchStorage(link, storage))
                }}
                isInvalid={!!linkErrors?.storage}
                errorMessage={linkErrors?.storage?.message}
              />

              {releasesStoredFile(link) && (
                <p className="text-sm text-warning-600">
                  这条链接原来上传的文件将在保存后删除
                </p>
              )}

              {link.storage === 's3' && (
                <FileUploadContainer
                  progress={activeUploads[link.key]}
                  uploaded={link.upload}
                  onUpload={(file, captcha) => {
                    void uploads.start(link.key, file, captcha)
                  }}
                  onRemove={() => {
                    setValue(`links.${index}`, discardUpload(link))
                    void trigger(`links.${index}`)
                  }}
                  errorMessage={linkErrors?.uploadToken?.message}
                />
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {link.storage === 's3' ? (
                  // 对象存储的地址与大小由服务端按文件写下: 这两格只展示, 置灰且不可点击。
                  // 禁用态只把整块变成半透明, 浅色主题下反而比可编辑的格子更白, 所以底色加深一档
                  <>
                    <Input
                      isDisabled
                      classNames={{ inputWrapper: 'bg-default-300' }}
                      label="资源链接"
                      placeholder="上传文件后自动生成链接"
                      value={
                        view === 's3-kept' ? (link.origin?.content ?? '') : ''
                      }
                    />
                    <Input
                      isDisabled
                      classNames={{ inputWrapper: 'bg-default-300' }}
                      label="大小"
                      placeholder="上传文件后自动填写"
                      value={
                        link.upload?.size ??
                        (view === 's3-kept' ? (link.origin?.size ?? '') : '')
                      }
                    />
                  </>
                ) : (
                  <>
                    <Controller
                      name={`links.${index}.content`}
                      control={control}
                      render={({ field }) => (
                        <Input
                          {...field}
                          isRequired
                          autoComplete="off"
                          label="资源链接"
                          placeholder={`请输入${SUPPORTED_RESOURCE_LINK_MAP[link.storage]}`}
                          isInvalid={!!linkErrors?.content}
                          errorMessage={linkErrors?.content?.message}
                          onBlur={() => {
                            field.onBlur()
                            void handleFetchTouchGalSize(link.key)
                          }}
                          onPaste={(e) => {
                            const pasted = e.clipboardData.getData('text')
                            if (!pasted.trim()) {
                              return
                            }
                            const { url, code } = parseResourceLink(pasted)
                            if (url !== pasted.trim() || code) {
                              e.preventDefault()
                              field.onChange(url)
                              if (code) {
                                setValue(`links.${index}.code`, code, {
                                  shouldValidate: true
                                })
                                toast.success('已自动识别并填入提取码')
                              }
                            }
                          }}
                        />
                      )}
                    />

                    <Controller
                      name={`links.${index}.size`}
                      control={control}
                      render={({ field }) => (
                        <Input
                          {...field}
                          isRequired
                          autoComplete="off"
                          label="大小 (MB 或 GB)"
                          placeholder="请输入资源大小，例如 1.024 GB"
                          isInvalid={!!linkErrors?.size}
                          errorMessage={linkErrors?.size?.message}
                        />
                      )}
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Controller
                  name={`links.${index}.code`}
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      autoComplete="off"
                      label="提取码"
                      placeholder="如果资源需要提取码，请填写"
                      isInvalid={!!linkErrors?.code}
                      errorMessage={linkErrors?.code?.message}
                    />
                  )}
                />

                <Controller
                  name={`links.${index}.password`}
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      autoComplete="off"
                      label="解压码"
                      placeholder="如果资源需要解压码，请填写"
                      isInvalid={!!linkErrors?.password}
                      errorMessage={linkErrors?.password?.message}
                    />
                  )}
                />
              </div>
            </CardBody>
          </Card>
        )
      })}
    </div>
  )
}
