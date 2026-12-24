import 'dotenv/config'
import { definePrismaConfig } from 'prisma/config'
import {
  defineConfig,
  postgres17,
  postgresDriver,
  prisma7Schema
} from '@prisma/orm-postgres/config'

export default definePrismaConfig({
  orm: defineConfig({
    contract: prisma7Schema('prisma/schema', {
      requiredCapabilities: [...postgres17, ...postgresDriver]
    }),
    output: 'prisma/generated',
    db: { connection: process.env.KUN_DATABASE_URL }
  }),
  // 仓库不收 Prisma 自带的 agent skills, 每条命令后面那句「skills 过期」的提示也关掉
  skills: { check: false }
})
