import { definePlugin } from '@shiqianjiang/ceru-plugin-sdk'

export default definePlugin(ctx => {
  ctx.actions.register('sample-label', async () => {
    await ctx.ui.views.setState('sample-view', { label: 'Test Tone 17' })
  })
})
