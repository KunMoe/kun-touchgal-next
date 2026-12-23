import { kunRoute } from '~/app/api/utils/kunRoute'
import { createGameFeedbackSchema } from '~/validations/game'
import { submitFeedback } from '~/server/ticket/feedback'

export const POST = kunRoute.post({
  auth: 'user',
  input: createGameFeedbackSchema,
  abuse: ['feedback.create'],
  handler: ({ input, actor }) =>
    submitFeedback({
      uid: actor.uid,
      gameId: input.gameId,
      content: input.content
    })
})
