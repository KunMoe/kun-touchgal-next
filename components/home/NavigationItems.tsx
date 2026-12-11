import { KunLinkButton } from '~/components/ui/LinkButton'
import { homeNavigationItems } from '~/constants/home'

interface Props {
  buttonSize: 'sm' | 'md' | 'lg'
}

// 这三个入口与站内其余文字链接一样不预取, 站外的论坛在新标签页打开。
// active:not-hover:opacity-50 是这组入口一直以来的按下样子: 按住后把指针移出、或在没有悬停能力的
// 设备上按下时降到 50%; 指针停在上面按下时仍是悬停的透明度
export const KunHomeNavigationItems = ({ buttonSize }: Props) => {
  return (
    <>
      {homeNavigationItems.map((item) => (
        <KunLinkButton
          key={item.label}
          href={item.href}
          prefetch={false}
          startContent={<item.icon className="w-5 h-5" />}
          className="w-full shadow-md opacity-70 active:not-hover:opacity-50"
          color={item.color}
          variant="flat"
          size={buttonSize}
          {...(item.isExternal
            ? { target: '_blank', rel: 'noopener noreferrer' }
            : null)}
        >
          {item.label}
        </KunLinkButton>
      ))}
    </>
  )
}
