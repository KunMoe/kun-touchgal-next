---
paths:
  - 'decision-making/7.edge-security-contract.md'
  - 'config/security-headers.ts'
  - 'next.config.ts'
  - 'lib/http/getRemoteIp.ts'
  - 'proxy.ts'
---

# 应用与边缘（Cloudflare、nginx）的安全分工

- 分工写在 `decision-making/7.edge-security-contract.md`：第一部分是应用自己保证的性质，第二部分是只能由边缘保证、待站长作答的义务，第三部分是发布后的核对清单，第四部分是暂缓项与重启条件。
- 应用自己保证的：静态安全头（`config/security-headers.ts`）、OIDC 对外地址由 `OIDC_ISSUER` 推导、`/api` 全部写方法的 CSRF、关着的 `/_next/image`。
- 只能由边缘保证的：源站只接受 Cloudflare 回源、转发头覆盖写、HSTS、HTML 缓存与注入脚本等。没有答复的按「不成立」理解。
- 新代码要依赖边缘行为（客户端 IP、转发头、缓存、注入脚本、安全头）之前先对照它；分工变了同步改它。
- 站长的答复不写进那份文档，也不写进仓库的任何地方：仓库是公开的，答复连同取址规则就是绕过说明。
- CSP 不进 `next.config.ts` 的 `headers()`：它会盖掉路由自设的 CSP，将来只能由 proxy 与 OIDC 桥设置。`config/security-headers.ts` 刻意不写的另外三个头（`Cache-Control`、HSTS、COOP）与理由在它的文件头。
- 客户端 IP 只经 `lib/http/getRemoteIp.ts` 取，它成立的前提是上面的前两条边缘义务，应用验证不了。
- 图片优化端点见 `images.md`，CSRF 的豁免与请求体截断见 `api-routes.md`。
