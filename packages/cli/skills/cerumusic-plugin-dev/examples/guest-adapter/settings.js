import { defineSurface } from '@shiqianjiang/ceru-plugin-sdk'

export default defineSurface(ctx => {
  const choose = document.createElement('button')
  const label = document.createElement('output')
  choose.textContent = 'Try child file'
  choose.onclick = async () => {
    choose.disabled = true
    try {
      const result = await ctx.invoke('try-child', null)
      label.textContent = typeof result === 'string' ? result : 'Unexpected response'
    } catch (error) {
      label.textContent = String(error)
    } finally {
      choose.disabled = false
    }
  }
  ctx.root.replaceChildren(choose, label)
  return () => {
    choose.onclick = null
    ctx.root.replaceChildren()
  }
})
