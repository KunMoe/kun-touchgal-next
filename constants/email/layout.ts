import { kunSiteOrigin } from '~/config/env.public'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { getCurrentSiteYear } from '~/utils/time'

// 全部邮件共用的外壳与积木。版式只在这里定, 模板只决定这封邮件说什么:
// 白底、左对齐的单栏 —— logo、标题、正文、一条虚线、版权行, 没有卡片与彩色页眉。
//
// 邮件客户端不是浏览器, 写法受其中最弱的那个约束:
// - 版式用 table 与行内样式, 不用 class。Gmail 在一部分场景下整段丢掉 <style>; 桌面版 Outlook
//   用 Word 排版, 不认 flex、max-width、图片上的 margin 与行内元素上的 padding
// - <style> 里只放丢了只会退化、不会乱的规则 (链接的颜色; 管理员正文里的宽图缩进版面, 丢了这条
//   宽图会撑出横向滚动, 外壳自己的版式不受影响)
// - 两个文字单元格带 word-break: break-word: 一串断不开的长字符 (没有连字符的长邮箱地址、贴进
//   正文的长链接) 在窄屏上折行, 而不是把整栏撑宽
// - logo 用 PNG: 桌面版 Outlook 不显示 WebP
//
// 积木收的都是可以直接放进 HTML 的片段, 不替调用方转义: 动态值由模板用 escapeHtml 转好再传进来

const INK = '#18181b'
const TEXT = '#27272a'
const MUTED = '#71717a'
const RULE = '#d4d4d8'
const BRAND = '#006fee'
const ALERT = '#dc2626'

// 西文与数字落在 Helvetica / Arial 上, 中文顺着往后落到各平台自带的黑体
const FONT =
  "'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif"
// 验证码用等宽字体: 字符集里同时有 0 与 O, 等宽字体的 0 带斜线或圆点
const MONO =
  "Consolas, 'SF Mono', SFMono-Regular, Menlo, 'Liberation Mono', monospace"

const LOGO_SIZE = 64

export const kunEmailHeading = (html: string) =>
  `<h1 style="margin: 0 0 20px 0; font-size: 26px; line-height: 34px; font-weight: bold; color: ${INK}">${html}</h1>`

// 标题上方的一行小字, 用来标出这封邮件的性质 (重要公告)
export const kunEmailEyebrow = (html: string) =>
  `<p style="margin: 0 0 8px 0; font-size: 14px; line-height: 20px; font-weight: bold; color: ${ALERT}">${html}</p>`

export const kunEmailText = (html: string) =>
  `<p style="margin: 0 0 16px 0">${html}</p>`

// 字体写在 <code> 上而不是 <p> 上: 外壳里给 Outlook 的那条 !important 字体规则点了 p 的名,
// 写在 p 上的等宽字体在 Outlook 里会被它盖掉
export const kunEmailCode = (html: string) =>
  `<p style="margin: 28px 0; line-height: 48px"><code style="font-family: ${MONO}; font-size: 40px; line-height: 48px; font-weight: bold; letter-spacing: 2px; color: ${INK}">${html}</code></p>`

// href 是已经转义过的属性值。留白用同色的边框而不是 padding: 桌面版 Outlook 忽略行内元素的
// padding; 边框在那里会被压细, 按钮小一圈但仍是按钮 (这一条出自资料, 没有在 Outlook 里看过)
export const kunEmailButton = (href: string, label: string) =>
  `<p style="margin: 28px 0"><a href="${href}" target="_blank" style="display: inline-block; background-color: ${BRAND}; border-top: 12px solid ${BRAND}; border-right: 24px solid ${BRAND}; border-bottom: 12px solid ${BRAND}; border-left: 24px solid ${BRAND}; border-radius: 6px; font-size: 15px; line-height: 20px; font-weight: bold; color: #ffffff; text-decoration: none">${label}</a></p>`

// 安全类邮件共用的结尾: 收件人没有做过这件事时该怎么办。与正文隔开一段, 小标题加一段小字
export const kunEmailNotYou = (html: string) =>
  `<p style="margin: 44px 0 4px 0; font-size: 14px; line-height: 22px; font-weight: bold; color: ${INK}">不是您本人操作?</p>
<p style="margin: 0 0 16px 0; font-size: 14px; line-height: 22px">${html}</p>`

// 虚线下面、版权行上面的一行小字 (群发邮件的联系方式与退订)
export const kunEmailFootnote = (html: string) =>
  `<p style="margin: 0 0 4px 0">${html}</p>`

interface KunEmailParts {
  // <title> 的文字
  title: string
  // 正文: 积木, 自上而下
  body: string[]
  // 虚线与版权行之间的落款: kunEmailFootnote, 自上而下; 事务邮件没有
  footer?: string[]
}

export const renderKunEmail = ({ title, body, footer = [] }: KunEmailParts) => {
  // 站点图标的 PNG 版本 (app/metadata.ts 的 apple 图标), 与页面上的 /logo.webp 是同一张图
  const logo = `${kunSiteOrigin()}/apple-touch-icon.png`
  const site = kunMoyuMoe.titleShort

  return `<!doctype html>
<html lang="zh-CN" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
    <title>${title}</title>
    <!--[if mso]>
      <noscript>
        <xml>
          <o:OfficeDocumentSettings>
            <o:PixelsPerInch>96</o:PixelsPerInch>
          </o:OfficeDocumentSettings>
        </xml>
      </noscript>
      <style>
        body, table, td, th, h1, h2, h3, h4, h5, h6, p, li, blockquote, a {
          font-family: 'Microsoft YaHei', Arial, sans-serif !important;
        }
      </style>
    <![endif]-->
    <style>
      body {
        margin: 0;
        padding: 0;
        -webkit-text-size-adjust: 100%;
        -ms-text-size-adjust: 100%;
      }
      img {
        border: 0;
        max-width: 100%;
        height: auto;
      }
      a {
        color: ${BRAND};
      }
    </style>
  </head>
  <body style="margin: 0; padding: 0; background-color: #ffffff">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff">
      <tr>
        <td align="center" style="padding: 40px 24px">
          <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 600px">
            <tr>
              <td align="left" style="padding: 0 0 40px 0">
                <img src="${logo}" width="${LOGO_SIZE}" height="${LOGO_SIZE}" alt="${site}" style="display: block; width: ${LOGO_SIZE}px; height: ${LOGO_SIZE}px" />
              </td>
            </tr>
            <tr>
              <td align="left" style="padding: 0 0 40px 0; font-family: ${FONT}; font-size: 15px; line-height: 24px; color: ${TEXT}; text-align: left; word-break: break-word">
                ${body.join('\n                ')}
              </td>
            </tr>
            <tr>
              <td align="left" style="padding: 28px 0 0 0; border-top: 1px dashed ${RULE}; font-family: ${FONT}; font-size: 14px; line-height: 22px; color: ${MUTED}; text-align: left; word-break: break-word">
                ${footer.join('\n                ')}
                <p style="margin: ${footer.length > 0 ? 12 : 0}px 0 0 0">© ${getCurrentSiteYear()} ${site}</p>
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>
`
}
