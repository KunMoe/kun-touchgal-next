import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { containsPattern } from '~/server/db/likePattern'
import { searchUserSchema } from '~/validations/user'

const searchUser = async (input: z.infer<typeof searchUserSchema>) => {
  const { query } = input

  const users: KunUser[] = await prisma.orm.public.user
    .where((user) => user.name.ilike(containsPattern(query)))
    .select('id', 'name', 'avatar')
    .orderBy((user) => user.id.asc())
    .limit(10)
    .all()

  return users
}

export const GET = kunRoute.get({
  auth: 'user',
  input: searchUserSchema,
  handler: async ({ input }) => searchUser(input)
})
