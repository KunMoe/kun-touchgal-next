import { Divider } from '~/components/ui/Divider'
import { RedirectSetting } from './RedirectSetting'
import { DisableRegisterSetting } from './DisableRegisterSetting'
import { ModerationSetting } from './ModerationSetting'
import { DlsiteSetting } from './DlsiteSetting'
import type { AdminDlsiteConfig, AdminRedirectConfig } from '~/types/api/admin'

interface Props {
  setting: AdminRedirectConfig
  disableRegister: boolean
  moderation: { enabled: boolean; dryRun: boolean }
  dlsite: AdminDlsiteConfig
}

export const AdminSetting = ({
  setting,
  disableRegister,
  moderation,
  dlsite
}: Props) => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">网站设置</h1>
      </div>

      <RedirectSetting setting={setting} />

      <Divider />

      <DisableRegisterSetting disableRegister={disableRegister} />

      <Divider />

      <ModerationSetting
        enabled={moderation.enabled}
        dryRun={moderation.dryRun}
      />

      <Divider />

      <DlsiteSetting dlsite={dlsite} />
    </div>
  )
}
