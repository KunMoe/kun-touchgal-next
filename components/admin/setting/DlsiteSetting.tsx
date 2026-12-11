'use client'

import { Card, CardBody } from '~/components/ui/Card'
import { Input } from '~/components/ui/Input'
import { useState } from 'react'
import { kunFetchPut } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import type { AdminDlsiteConfig } from '~/types/api/admin'
import { KunButton } from '~/components/ui/Button'

interface Props {
  dlsite: AdminDlsiteConfig
}

export const DlsiteSetting = ({ dlsite }: Props) => {
  const [couponLink, setCouponLink] = useState(dlsite.couponLink)
  const [affiliateId, setAffiliateId] = useState(dlsite.affiliateId)

  const [isSetting, setIsSetting] = useState(false)
  const handleApplyDlsite = async () => {
    setIsSetting(true)
    try {
      const res = await kunFetchPut('/admin/setting/dlsite', {
        couponLink,
        affiliateId
      })
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        toast.success('应用设置成功')
      }
    } catch (error) {
      errorReporter(error)
    } finally {
      setIsSetting(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardBody className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold">DLsite 推广</h3>
            <p className="text-sm text-default-500">
              游戏页「购买」菜单里与 DLsite 有关的两项, 留空即不启用
            </p>
          </div>
          <Input
            label="DLsite 优惠券链接"
            value={couponLink}
            onChange={(e) => setCouponLink(e.target.value)}
            placeholder="https://"
            description="「领取优惠券」一项的地址, 只在填了 DLsite 编号的游戏上显示; 留空则不显示这一项"
          />
          <Input
            label="DLsite 推广 ID"
            value={affiliateId}
            onChange={(e) => setAffiliateId(e.target.value)}
            description="拼进游戏的 DLsite 购买链接; 留空则链接指向不带推广 ID 的作品页"
          />
        </CardBody>
      </Card>

      <div className="flex items-center justify-between gap-4">
        <p className="text-default-500">
          DLsite 推广设置需要点击应用设置才能使设置生效
        </p>
        <KunButton
          variant="shadow"
          color="primary"
          onPress={handleApplyDlsite}
          isPending={isSetting}
        >
          应用设置
        </KunButton>
      </div>
    </div>
  )
}
