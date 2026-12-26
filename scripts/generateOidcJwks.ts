import { randomBytes, randomUUID } from 'crypto'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'
import { parse } from 'dotenv'
import { generateKeyPair, exportJWK, calculateJwkThumbprint } from 'jose'

// 一次性脚本：生成 OIDC Provider 的 RS256 签名密钥（JWK Set）、cookie 密钥与
// client_secret 加密 KEK，写入 .env 的 OIDC_JWKS / OIDC_COOKIE_KEYS / OIDC_SECRET_ENC_KEY。
// 三个键各判各的，已有非空值的不动：换掉签名密钥会让已签发的 ID Token 验不过，换掉 KEK 会让
// 库里的 client_secret 解不开，都不能因为缺了另一个键而连带发生。
// 运行：pnpm exec esno scripts/generateOidcJwks.ts
const ENV_PATH = resolve(process.cwd(), '.env')

const createJwks = async () => {
  const { privateKey } = await generateKeyPair('RS256', { extractable: true })
  const jwk = await exportJWK(privateKey)
  jwk.use = 'sig'
  jwk.alg = 'RS256'
  jwk.kid = await calculateJwkThumbprint(jwk)
  console.log(`新签名密钥的 kid：${jwk.kid}`)
  return JSON.stringify({ keys: [jwk] })
}

const GENERATORS: Record<string, () => string | Promise<string>> = {
  OIDC_JWKS: createJwks,
  OIDC_COOKIE_KEYS: () => `${randomUUID()},${randomUUID()}`,
  OIDC_SECRET_ENC_KEY: () => randomBytes(32).toString('base64url')
}

const upsertEnv = (content: string, key: string, value: string) => {
  const line = `${key} = '${value}'`
  const re = new RegExp(`^${key}\\s*=.*$`, 'm')
  if (re.test(content)) {
    return content.replace(re, line)
  }
  const sep = content.endsWith('\n') || content.length === 0 ? '' : '\n'
  return `${content}${sep}${line}\n`
}

const main = async () => {
  if (!existsSync(ENV_PATH)) {
    console.error('.env 不存在，请先创建 .env')
    process.exit(1)
  }

  let content = readFileSync(ENV_PATH, 'utf-8')
  // 用应用读 .env 的同一个解析器判断有没有值
  const current = parse(content)
  const missing = Object.keys(GENERATORS).filter((key) => !current[key]?.trim())
  if (!missing.length) {
    console.log(`${Object.keys(GENERATORS).join(' / ')} 已存在非空值，跳过生成`)
    return
  }

  for (const key of missing) {
    content = upsertEnv(content, key, await GENERATORS[key]())
  }
  writeFileSync(ENV_PATH, content)
  console.log(`已写入 .env：${missing.join(' / ')}`)
}

await main()
