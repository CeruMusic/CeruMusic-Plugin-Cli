import { definePlugin } from '@shiqianjiang/ceru-plugin-sdk'

export default definePlugin(async ctx => {
  const { instance } = await ctx.wasm.instantiate('pcm-frames')
  const completeFrames = instance.exports.complete_frames
  if (typeof completeFrames !== 'function') {
    throw new Error('pcm-frames must export complete_frames(i32) -> i32')
  }

  ctx.actions.register('sample-label', async () => {
    const frames = completeFrames(22)
    await ctx.ui.views.setState('sample-view', { label: `22 bytes = ${frames} complete frames` })
  })
})
