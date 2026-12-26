import { kunMoyuMoe } from '~/config/moyu-moe'
import { escapeHtml } from '~/utils/escapeHtml'
import { kunDocumentTitle } from '~/utils/pageMetadata'
import type { ErrorOut, KoaContextWithOIDC } from 'oidc-provider'

// provider 自己输出给浏览器的三种整页 HTML: 出错页、登出确认页、登出完成页 (接在 provider.ts 的
// 配置上)。它们不经 Next 渲染, 拿不到站点的布局与样式表, 所以样式写在页面里, 只用系统字体与本站的
// 图片, 不引用第三方资源。深浅色跟随系统: 站点的主题开关存在 localStorage, 没有脚本的页面读不到

// 不往里面插值: 内容固定, 将来的 CSP 才能按哈希放行这一段
const PAGE_STYLE = `
:root { color-scheme: light dark; --page: #ffffff; --card: #ffffff; --text: #11181c; --muted: #71717a; --line: #e4e4e7; --link: #006fee; }
@media (prefers-color-scheme: dark) { :root { --page: #000000; --card: #18181b; --text: #ecedee; --muted: #a1a1aa; --line: #3f3f46; --link: #338ef7; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px 16px; background: var(--page); color: var(--text); font: 16px/1.6 system-ui, -apple-system, 'Helvetica Neue', Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif; }
main { width: 100%; max-width: 448px; padding: 32px 24px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); overflow-wrap: anywhere; }
img { display: block; }
h1 { margin: 16px 0 8px; font-size: 20px; line-height: 1.4; }
p { margin: 0 0 16px; font-size: 14px; color: var(--muted); }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; user-select: all; }
a { font-size: 14px; color: var(--link); }
.actions { display: flex; gap: 12px; margin: 24px 0; }
button { flex: 1; min-height: 40px; padding: 8px 16px; border: 2px solid var(--line); border-radius: 12px; background: transparent; color: inherit; font: inherit; font-size: 14px; cursor: pointer; }
button[name='logout'] { border-color: #006fee; background: #006fee; color: #ffffff; }
a:focus-visible, button:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
`

interface OidcPage {
  // 标题与说明是纯文本, 由模板转义
  title: string
  message: string
  // 说明下面的 HTML 片段, 原样插入: 动态值由调用方先过 escapeHtml
  extraHtml?: string
}

const SITE = kunMoyuMoe.titleShort

const sendPage = (
  ctx: KoaContextWithOIDC,
  { title, message, extraHtml = '' }: OidcPage
) => {
  ctx.type = 'html'
  ctx.body = `<!doctype html>
<html lang="zh-Hans">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${escapeHtml(kunDocumentTitle(title))}</title>
    <style>${PAGE_STYLE}</style>
  </head>
  <body>
    <main>
      <img src="/logo.webp" alt="" width="50" height="50" />
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
      ${extraHtml}
      <a href="/">返回 ${SITE} 首页</a>
    </main>
  </body>
</html>
`
}

const clientNameOf = (ctx: KoaContextWithOIDC) =>
  ctx.oidc.client?.clientName || ctx.oidc.client?.clientId

// 授权与登出两条路径的错误都到这里 (配置项 renderError)。只写错误码: error_description 是英文的
// 协议细节, error_detail 可能带着请求内容或内部报错。状态码由上游在调用之前设好
export const renderOidcError = (ctx: KoaContextWithOIDC, out: ErrorOut) =>
  sendPage(ctx, {
    title: '请求没有完成',
    message:
      out.error === 'server_error'
        ? '服务暂时出错，请稍后回到原来的应用重试。'
        : '这次登录或退出的请求无效或已过期，请回到原来的应用重新操作。',
    extraHtml: `<p>错误码：<code>${escapeHtml(out.error)}</code></p>`
  })

// 登出确认页 (rpInitiatedLogout.logoutSource)。form 由上游给出、原样放进页面, 它的 id 是
// op.logoutForm, 里面带 xsrf; 两个按钮在表单外面, 靠 form 属性提交它。点退出要带上 logout=yes:
// 上游据此销毁 provider 会话, siteLogout.ts 据此一并退出本站。不带的只撤销这个应用的授权
export const renderOidcLogoutConfirm = (
  ctx: KoaContextWithOIDC,
  form: string
) => {
  const client = clientNameOf(ctx)
  sendPage(ctx, {
    title: client ? `要同时退出 ${SITE} 吗？` : `要退出 ${SITE} 吗？`,
    message: client
      ? `你正在退出「${client}」。选择「退出 ${SITE}」，这个浏览器里的 ${SITE} 也会一起退出登录。`
      : `有应用请求退出你在这个浏览器里的 ${SITE} 登录。`,
    extraHtml: `${form}
      <div class="actions">
        <button type="submit" form="op.logoutForm" name="logout" value="yes">退出 ${SITE}</button>
        <button type="submit" form="op.logoutForm">保持登录</button>
      </div>`
  })
}

// 登出完成页 (rpInitiatedLogout.postLogoutSuccessSource), 依赖方没给 post_logout_redirect_uri 时
// 才会到。点「保持登录」也落在这里: 有依赖方时上游带上 client_id; 没有时地址与真的退出了完全相同,
// 只能看 provider 会话的 cookie 还在不在 (真的退出时上游已经清掉它)
export const renderOidcLogoutDone = (ctx: KoaContextWithOIDC) => {
  const client = clientNameOf(ctx)
  const keptLogin =
    client !== undefined ||
    ctx.cookies.get(ctx.oidc.provider.cookieName('session')) !== undefined
  if (!keptLogin) {
    sendPage(ctx, {
      title: '已退出登录',
      message: '现在可以关闭这个页面了。'
    })
    return
  }
  sendPage(ctx, {
    title: client ? `已退出「${client}」` : '没有退出登录',
    message: `你在 ${SITE} 的登录状态没有改变。`
  })
}
