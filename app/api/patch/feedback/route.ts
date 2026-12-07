import { kunRoute } from '~/app/api/utils/kunRoute'
import { createPatchFeedbackSchema } from '~/validations/patch'
import { submitFeedback } from '~/server/ticket/feedback'

export const POST = kunRoute.post({
  auth: 'user',
  input: createPatchFeedbackSchema,
  abuse: ['feedback.create'],
  handler: ({ input, actor }) =>
    submitFeedback({
      uid: actor.uid,
      patchId: input.patchId,
      content: input.content
    })
})
