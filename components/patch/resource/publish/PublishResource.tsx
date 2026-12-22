'use client'

import { useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from '~/components/ui/Link'
import {
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Progress } from '~/components/ui/Progress'
import toast from 'react-hot-toast'
import { kunFetchPost } from '~/utils/kunFetch'
import { ResourceLinksInput } from './ResourceLinksInput'
import { ResourceDetailsForm } from './ResourceDetailsForm'
import { ResourceSectionSelect } from './ResourceSectionSelect'
import { emptyLink, toRequest } from '../form/linkDraft'
import { resourceFormResolver } from '../form/resolver'
import { useResourceUploads } from '../form/useResourceUploads'
import { Upload, Gamepad2, Puzzle } from 'lucide-react'
import {
  RESOURCE_SECTION_MAP,
  RESOURCE_SECTION_TYPE_MAP,
  SUPPORTED_RESOURCE_SECTION
} from '~/constants/resource'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { useUserStore } from '~/store/userStore'
import { patchKunUser } from '~/store/session'
import { can, defaultLinkStorage } from '~/constants/permission'
import { POINT_RULES } from '~/constants/points'
import type { PatchResource } from '~/types/api/patch'
import type { ResourceFormValues } from '../form/linkDraft'
import { contentPhase } from '~/constants/contentStatus'
import { KunButton } from '~/components/ui/Button'
import { kunUploadQuotaView } from './uploadQuotaView'
import type { KunDailyQuota } from '~/utils/dailyQuota'

// 对象存储的每日额度。只在有对象存储权限的分支里渲染: 读额度这件事不牵连用不到它的用户
const UploadQuotaNotice = ({ quota }: { quota: KunDailyQuota }) => {
  const view = kunUploadQuotaView(quota)

  return (
    <div className="space-y-1">
      <p>{view.limit}</p>
      <p>{view.usage}</p>
      <Progress size="sm" value={view.percent} aria-label="今日上传额度" />
    </div>
  )
}

interface CreateResourceProps {
  patchId: number
  onClose: () => void
  onSuccess?: (res: PatchResource) => void
}

export const PublishResource = ({
  patchId,
  onClose,
  onSuccess
}: CreateResourceProps) => {
  const createDefaultLink = (section: string) =>
    emptyLink(defaultLinkStorage(user, section))

  const [creating, setCreating] = useState(false)
  const creatingRef = useRef(false)
  const user = useUserStore((state) => state.user)
  // 发布官方资源的角色默认进 Galgame 分区, 其余角色先选分区
  const isOfficialPublisher = can(user, 'resource.officialBadge')
  const defaultSection = isOfficialPublisher ? 'galgame' : 'patch'
  const needsSectionPreselection = !isOfficialPublisher
  const [sectionConfirmed, setSectionConfirmed] = useState(
    !needsSectionPreselection
  )

  const {
    control,
    reset,
    clearErrors,
    getValues,
    setValue,
    trigger,
    formState: { errors },
    watch
  } = useForm<ResourceFormValues>({
    // eslint-disable-next-line kun/inv-form-03 -- 资源表单校验的是 toRequest 之后的请求体, 由 setValue / trigger 驱动, 不走 handleSubmit; 错误出口在 ResourceLinksInput 与 ResourceDetailsForm
    resolver: resourceFormResolver,
    defaultValues: {
      patchId,
      name: '',
      section: defaultSection,
      type: [],
      language: [],
      platform: [],
      emulatorType: [],
      modelName: '',
      note: '',
      links: [createDefaultLink(defaultSection)]
    }
  })

  const uploads = useResourceUploads({ getValues, setValue, trigger })

  const handleRewriteResource = async () => {
    if (creatingRef.current || uploads.uploading) {
      return
    }

    creatingRef.current = true
    setCreating(true)
    try {
      const res = await kunFetchPost('/patch/resource', toRequest(getValues()))
      kunErrorHandler(res, (value) => {
        reset()
        // 奖励在落库时就发了, 与资源处在哪个阶段无关
        patchKunUser({ moemoepointDelta: POINT_RULES.resourcePublish.credit })
        // 按阶段穷举: 新增阶段时这里编译不过, 不会再漏掉一种提示 (P26-04)
        const phase = contentPhase('resource', value.status)
        switch (phase) {
          case 'public':
            onSuccess?.(value)
            toast.success('发布成功')
            break
          case 'pending':
            // 被预审拦下送去审核: 作者自己的列表里看得到 (带「待审核」标记), 别人看不到
            onSuccess?.(value)
            toast.success('发布成功，资源正在审核中，通过前仅你和管理员可见')
            break
          // 发布不会得到隐藏的资源; 认不出的编码按隐藏处理, 与待初审一样只提示已提交
          case 'awaitingApproval':
          case 'hidden':
            toast.success('资源已提交审核，通过后将自动显示')
            onClose()
            break
          default:
            phase satisfies never
        }
      })
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  const sectionIcons: Record<string, ReactNode> = {
    galgame: <Gamepad2 className="size-8" />,
    patch: <Puzzle className="size-8" />
  }

  return (
    <ModalContent>
      <ModalHeader className="flex-col space-y-2">
        <h3 className="text-lg">发布资源</h3>
        {(sectionConfirmed || !needsSectionPreselection) && (
          <div className="text-sm font-medium text-default-500">
            {can(user, 'storage.s3') ? (
              <UploadQuotaNotice quota={user.dailyUploadMb} />
            ) : (
              <>
                普通用户至少上传 3
                个有效资源后可申请创作者，创作者每日上传额度更高，详情见
                <Link href="/apply">创作者申请页面</Link>
              </>
            )}
          </div>
        )}
      </ModalHeader>

      <ModalBody>
        {needsSectionPreselection && !sectionConfirmed ? (
          <div className="flex flex-col items-center justify-center gap-6 py-8">
            <h3 className="text-xl font-semibold">请先选择资源的类别</h3>
            <div className="flex gap-4">
              {SUPPORTED_RESOURCE_SECTION.map((s) => (
                <KunButton
                  key={s}
                  size="lg"
                  variant="bordered"
                  className="flex h-24 w-40 flex-col gap-2"
                  onPress={() => {
                    setValue('section', s)
                    setValue('links', [createDefaultLink(s)])
                    clearErrors('links')
                    setValue(
                      'type',
                      watch().type.filter((t) =>
                        RESOURCE_SECTION_TYPE_MAP[s]?.includes(t)
                      )
                    )
                    setSectionConfirmed(true)
                  }}
                >
                  {sectionIcons[s]}
                  {RESOURCE_SECTION_MAP[s]}
                </KunButton>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {!needsSectionPreselection && (
              <ResourceSectionSelect
                errors={errors}
                section={watch().section}
                setSection={(content) => {
                  setValue('section', content)
                  setValue('links', [createDefaultLink(content)])
                  clearErrors('links')
                  setValue(
                    'type',
                    watch().type.filter((t) =>
                      RESOURCE_SECTION_TYPE_MAP[content]?.includes(t)
                    )
                  )
                }}
              />
            )}

            <ResourceLinksInput
              control={control}
              errors={errors}
              getValues={getValues}
              setValue={setValue}
              trigger={trigger}
              watch={watch}
              section={watch().section}
              uploads={uploads}
            />

            <ResourceDetailsForm
              control={control}
              errors={errors}
              section={watch().section}
            />
          </div>
        )}
      </ModalBody>

      <ModalFooter className="flex-col items-end">
        <div className="flex items-center gap-2">
          <KunButton variant="light" onPress={onClose}>
            取消
          </KunButton>
          {(sectionConfirmed || !needsSectionPreselection) && (
            <KunButton
              color="primary"
              isPending={creating}
              isDisabled={uploads.uploading}
              endContent={<Upload className="size-4" />}
              onPress={handleRewriteResource}
            >
              提交资源
            </KunButton>
          )}
        </div>

        {creating && (
          <p className="text-xs text-default-500">
            正在提交资源，请不要关闭此窗口，提交完成后会有提示。
          </p>
        )}
      </ModalFooter>
    </ModalContent>
  )
}
