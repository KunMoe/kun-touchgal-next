'use client'

import { useShallow } from 'zustand/react/shallow'
import { useRef, useState } from 'react'
import localforage from 'localforage'
import { useCreateGameStore } from '~/store/editStore'
import { patchKunUser } from '~/store/session'
import toast from 'react-hot-toast'
import { kunFetchFormData } from '~/utils/kunFetch'
import { kunErrorHandler, errorReporter } from '~/utils/kunErrorHandler'
import { gameCreateSchema } from '~/validations/edit'
import { POINT_RULES } from '~/constants/points'
import { useRouter } from '@bprogress/next/app'
import { cn } from '~/utils/cn'
import { normalizeStringArray } from '~/utils/normalizeStringArray'
import { removeGameNameFromAlias } from '~/utils/removeGameNameFromAlias'
import { clearScreenshotDraft, settleScreenshotDraft } from './screenshotDraft'
import type { Dispatch, SetStateAction } from 'react'
import type { CreateGameRequestData } from '~/store/editStore'
import { KunButton } from '~/components/ui/Button'

type SetCreateErrors = Dispatch<
  SetStateAction<Partial<Record<keyof CreateGameRequestData, string>>>
>

export const useCreateGamePublish = (setErrors: SetCreateErrors) => {
  const router = useRouter()
  const { data, resetData } = useCreateGameStore(
    useShallow((state) => ({ data: state.data, resetData: state.resetData }))
  )

  const [creating, setCreating] = useState(false)
  const creatingRef = useRef(false)
  const handleSubmit = async () => {
    // 置位必须早于任何 await: 下方 localforage.getItem 是 IndexedDB 异步往返, 期间
    // isDisabled 仍为 false, 双击会让两次提交并发各自 POST /edit, 而未填外部 ID 的
    // 游戏在服务端无唯一约束兜底 (name 不唯一, unique_id 逐次随机), 会落库两条.
    // ref + state 双写照 PublishResource.tsx 的同款提交防抖
    if (creatingRef.current) {
      return
    }
    creatingRef.current = true
    setCreating(true)

    // 只有没发布成才解禁。发布成了就一直在途到离开本页: 跳转要一会儿, 这期间表单还在屏幕上, 封面区与
    // 截图区也凭这个状态停用 (CreateGame.tsx)
    let published = false
    try {
      const localeBannerBlob: Blob | null = await localforage.getItem(
        'kun-touchgal-banner'
      )
      const localeOriginalBannerBlob: Blob | null = await localforage.getItem(
        'kun-touchgal-banner-original'
      )
      if (!localeBannerBlob) {
        toast.error('未检测到预览图片')
        return
      }
      // 截图草稿也在发请求之前取好, 并且等还在编码的那几张写进去 (screenshotDraft.ts 的队列): 一次拖进
      // 十几张、没处理完就点了发布, 直接读只读得到处理完的那几张
      const screenshots = await settleScreenshotDraft()

      const sanitizedAlias = removeGameNameFromAlias(
        normalizeStringArray(data.alias),
        data.name
      )
      const sanitizedTag = normalizeStringArray(data.tag)

      const result = gameCreateSchema.safeParse({
        ...data,
        banner: localeBannerBlob,
        alias: JSON.stringify(sanitizedAlias),
        tag: JSON.stringify(sanitizedTag),
        vndbTags: JSON.stringify(data.vndbTags),
        vndbDevelopers: JSON.stringify(data.vndbDevelopers),
        bangumiTags: JSON.stringify(data.bangumiTags),
        bangumiDevelopers: JSON.stringify(data.bangumiDevelopers),
        steamTags: JSON.stringify(data.steamTags),
        steamDevelopers: JSON.stringify(data.steamDevelopers),
        dlsiteTags: JSON.stringify(data.dlsiteTags)
      })
      if (!result.success) {
        const newErrors: Partial<Record<keyof CreateGameRequestData, string>> =
          {}
        result.error.issues.forEach((err) => {
          if (err.path.length) {
            newErrors[err.path[0] as keyof CreateGameRequestData] = err.message
            toast.error(err.message)
          }
        })
        setErrors(newErrors)
        return
      } else {
        setErrors({})
      }

      const formDataToSend = new FormData()
      formDataToSend.append('banner', localeBannerBlob!)
      if (localeOriginalBannerBlob) {
        formDataToSend.append('bannerOriginal', localeOriginalBannerBlob)
      }
      formDataToSend.append('name', data.name)
      formDataToSend.append('vndbId', data.vndbId)
      formDataToSend.append('vndbRelationId', data.vndbRelationId)
      formDataToSend.append('bangumiId', data.bangumiId)
      formDataToSend.append('steamId', data.steamId)
      formDataToSend.append('dlsiteCode', data.dlsiteCode)
      formDataToSend.append('officialLink', data.officialLink)
      formDataToSend.append('pvLink', data.pvLink)
      formDataToSend.append('dlsiteCircleName', data.dlsiteCircleName)
      formDataToSend.append('dlsiteCircleLink', data.dlsiteCircleLink)
      formDataToSend.append('vndbTags', JSON.stringify(data.vndbTags))
      formDataToSend.append(
        'vndbDevelopers',
        JSON.stringify(data.vndbDevelopers)
      )
      formDataToSend.append('bangumiTags', JSON.stringify(data.bangumiTags))
      formDataToSend.append(
        'bangumiDevelopers',
        JSON.stringify(data.bangumiDevelopers)
      )
      formDataToSend.append('steamTags', JSON.stringify(data.steamTags))
      formDataToSend.append(
        'steamDevelopers',
        JSON.stringify(data.steamDevelopers)
      )
      formDataToSend.append('dlsiteTags', JSON.stringify(data.dlsiteTags))
      formDataToSend.append('introduction', data.introduction)
      formDataToSend.append('alias', JSON.stringify(sanitizedAlias))
      formDataToSend.append('tag', JSON.stringify(sanitizedTag))
      formDataToSend.append('released', data.released)
      formDataToSend.append('contentLimit', data.contentLimit)

      toast('正在发布中 ... 这可能需要 10s 左右的时间, 这取决于您的网络环境')

      const res = await kunFetchFormData('/edit', formDataToSend)
      if (typeof res === 'string') {
        kunErrorHandler(res, () => undefined)
        return
      }

      // 游戏已经建成, 下面的每一步都留在 try 里、按钮保持在途: 截图要传几秒, 这期间解禁按钮,
      // 再点一次就是重复创建
      published = true
      patchKunUser({ moemoepointDelta: POINT_RULES.galgamePublish.credit })

      // 本地的草稿 (表单、封面、截图) 在这一刻就作废, 不等截图传完: 传到一半刷新或关掉页面, 回到建档页
      // 看到的要是空表单, 否则原样的草稿再点一次发布就是重复创建。表单只清存下来的那一份, 屏幕上的
      // 留到跳转之后; 要传的截图已经在内存里。清不掉 (如 Safari 无痕) 只提示, 不能拦住下面的上传与跳转
      useCreateGameStore.persist.clearStorage()
      try {
        await Promise.all([
          localforage.removeItem('kun-touchgal-banner'),
          localforage.removeItem('kun-touchgal-banner-original'),
          clearScreenshotDraft()
        ])
      } catch (error) {
        errorReporter(error)
      }

      // 截图逐张传到新游戏名下 (建档请求带着封面与原图, 装不下它们)。传不上去的不拦跳转:
      // 游戏已经在了, 缺的截图到重写页的「游戏截图」里补
      let failedScreenshots = 0
      if (screenshots.length) {
        toast(`游戏已创建, 正在上传 ${screenshots.length} 张游戏截图 ...`)
      }
      for (const [index, image] of screenshots.entries()) {
        const screenshotForm = new FormData()
        screenshotForm.append('gameId', String(res.id))
        screenshotForm.append('image', image)
        const uploaded = await kunFetchFormData(
          '/game/screenshot',
          screenshotForm
        )
        if (typeof uploaded === 'string') {
          failedScreenshots += 1
          toast.error(`第 ${index + 1} 张游戏截图上传失败: ${uploaded}`)
        }
      }

      if (failedScreenshots) {
        toast.error(
          `发布完成, 但有 ${failedScreenshots} 张游戏截图没有传上去, 可以在游戏的编辑页面里补传`
        )
      } else {
        toast.success('发布完成, 正在为您跳转到资源介绍页面')
      }
      router.push(`/${res.uniqueId}`)
      resetData()
    } catch (error) {
      errorReporter(error)
    } finally {
      if (!published) {
        creatingRef.current = false
        setCreating(false)
      }
    }
  }

  return { creating, handleSubmit }
}

interface Props {
  onPress: () => void
  isPending: boolean
  className?: string
  children?: string
}

export const PublishButton = ({
  onPress,
  isPending,
  className,
  children = '发布游戏'
}: Props) => {
  return (
    <KunButton
      color="primary"
      onPress={onPress}
      className={cn('w-full', className)}
      isPending={isPending}
    >
      {children}
    </KunButton>
  )
}
