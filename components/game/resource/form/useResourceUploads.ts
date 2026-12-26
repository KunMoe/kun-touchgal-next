'use client'

import toast from 'react-hot-toast'
import { useEffect, useRef, useState } from 'react'
import { attachUpload } from './linkDraft'
import { KUN_FETCH_NETWORK_MESSAGE, kunFetchPost } from '~/utils/kunFetch'
import { kunPutWithRetry } from '~/utils/kunPutWithProgress'
import { kunAnnounce } from '~/components/kun/toast/announcement'
import type {
  UseFormGetValues,
  UseFormSetValue,
  UseFormTrigger
} from 'react-hook-form'
import type { ResourceFormValues } from './linkDraft'
import type { KunPutFailure } from '~/utils/kunPutWithProgress'

export interface ResourceUploadProgress {
  fileName: string
  bytes: number
  progress: number
  // 上一次传到一半断了, 正在等着重传或者已经在重传
  isRetrying: boolean
}

interface UploadForm {
  getValues: UseFormGetValues<ResourceFormValues>
  setValue: UseFormSetValue<ResourceFormValues>
  trigger: UseFormTrigger<ResourceFormValues>
}

const withoutKey = <T>(record: Record<string, T>, key: string) => {
  const { [key]: _removed, ...rest } = record
  return rest
}

const reportPutFailure = ({ status, body }: KunPutFailure) => {
  // eslint-disable-next-line no-console -- 客户端没有日志出口 (上报暂缓, T38 S5), 只留在浏览器控制台
  console.error('[upload] failed', { status, body })
  const detail = body || (status ? `HTTP ${status}` : KUN_FETCH_NETWORK_MESSAGE)
  toast.error(
    `上传失败: ${detail.length > 200 ? `${detail.slice(0, 200)}…` : detail}`
  )
}

// 进行中的上传, 按链接草稿的 key 索引 (不按数组下标: 上传期间链接可以增删)。一条链接
// 同时至多一次上传; 传完的结果按 key 写回它的链接 (attachUpload), 那条链接已经不在或者
// 不再是对象存储就作废。链接被删、换了存储类型时由调用方 cancel, 表单卸载时全部中止
export const useResourceUploads = ({
  getValues,
  setValue,
  trigger
}: UploadForm) => {
  const [uploads, setUploads] = useState<
    Record<string, ResourceUploadProgress>
  >({})
  const controllers = useRef(new Map<string, AbortController>())

  useEffect(() => {
    const live = controllers.current
    return () => {
      for (const controller of live.values()) {
        controller.abort()
      }
      live.clear()
    }
  }, [])

  const cancel = (key: string) => {
    const controller = controllers.current.get(key)
    if (!controller) {
      return
    }
    controller.abort()
    controllers.current.delete(key)
    setUploads((prev) => withoutKey(prev, key))
  }

  // 把这条链接重新校验一遍: 新加的对象存储链接上传失败或被移除之后, 提示「请先上传资源文件」;
  // 传完之后清掉这条提示
  const validateLink = (key: string) => {
    const index = getValues('links').findIndex((link) => link.key === key)
    if (index !== -1) {
      void trigger(`links.${index}`)
    }
  }

  const start = async (key: string, file: File, captcha: string) => {
    if (controllers.current.has(key)) {
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    controllers.current.set(key, controller)
    setUploads((prev) => ({
      ...prev,
      [key]: {
        fileName: file.name,
        bytes: file.size,
        progress: 0,
        isRetrying: false
      }
    }))

    // 被中止的上传不是失败: 链接已经不在了, 没有可提示的对象, 每一步之后先看 signal
    try {
      const staged = await kunFetchPost('/upload/init', {
        fileName: file.name,
        fileSize: file.size,
        captcha
      })
      if (signal.aborted) {
        return
      }
      if (typeof staged === 'string') {
        toast.error(staged)
        return
      }

      const failure = await kunPutWithRetry(staged.uploadUrl, file, {
        signal,
        // 进度事件约 50ms 一次, 百分比没变就不重渲染
        onProgress: (progress) =>
          setUploads((prev) =>
            prev[key] && prev[key].progress !== progress
              ? { ...prev, [key]: { ...prev[key], progress } }
              : prev
          ),
        onRetry: () => {
          setUploads((prev) =>
            prev[key]
              ? {
                  ...prev,
                  [key]: { ...prev[key], progress: 0, isRetrying: true }
                }
              : prev
          )
          kunAnnounce(`${file.name} 上传中断, 正在重试`)
        }
      })
      if (signal.aborted) {
        return
      }
      if (failure) {
        reportPutFailure(failure)
        return
      }

      const completed = await kunFetchPost('/upload/complete', {
        token: staged.token
      })
      if (signal.aborted) {
        return
      }
      if (typeof completed === 'string') {
        toast.error(completed)
        return
      }

      const links = getValues('links')
      const next = attachUpload(links, key, {
        token: completed.fileToken,
        fileName: file.name,
        size: completed.fileSize
      })
      const index = next.findIndex((link) => link.key === key)
      if (next !== links && index !== -1) {
        setValue(`links.${index}`, next[index])
      }
    } finally {
      // 被 cancel 的上传已经由 cancel 清掉自己的条目; 同一个 key 上可能已经开始了下一次上传
      if (controllers.current.get(key) === controller) {
        controllers.current.delete(key)
        setUploads((prev) => withoutKey(prev, key))
        validateLink(key)
      }
    }
  }

  return {
    uploads,
    uploading: Object.keys(uploads).length > 0,
    start,
    cancel
  }
}

export type ResourceUploads = ReturnType<typeof useResourceUploads>
