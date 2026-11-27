// A horizontal swipe across the view turns the assembly through half a revolution.
export function enableDragRotation(surface, model, canRotate) {
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  let pointer = null
  let lastX

  surface.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || pointer !== null || !canRotate()) return
    pointer = event.pointerId
    lastX = event.clientX
    surface.setPointerCapture(pointer)
  }, options)

  surface.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return
    if (canRotate() && surface.clientWidth > 0) {
      model.rotateY((event.clientX - lastX) * Math.PI / surface.clientWidth)
    }
    lastX = event.clientX
  }, options)

  function finish(event) {
    if (event.pointerId === pointer) pointer = null
  }

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    surface.addEventListener(type, finish, options)
  }
  return () => listeners.abort()
}
