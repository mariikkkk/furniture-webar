import * as THREE from 'three'
import { enableDragRotation } from './ar-rotation.js'
import { lightScene } from './assembly.js'

export function startWebXr(overlay, model, onPlacement, onExit, onStatus, onTracking) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local')

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  const root = new THREE.Group()
  root.add(model)
  const viewPosition = new THREE.Vector3()
  const pointInFront = new THREE.Vector3()
  const surfaceNormal = new THREE.Vector3()
  const anchorRotation = new THREE.Quaternion()
  const anchorAngles = new THREE.Euler(0, 0, 0, 'YXZ')
  const cameraOffset = new THREE.Vector3()
  const previousOffset = new THREE.Vector3()
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.095, 0.115, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffc059, side: THREE.DoubleSide })
  )
  reticle.visible = false
  lightScene(scene)
  scene.add(reticle, root)
  root.visible = false

  let session
  let hitSource
  let lowerHitSource
  let stopped = false
  let placement
  let canPlaceInFront = false
  let anchor

  const surface = overlay.querySelector('#ar-rotation')
  const removeDrag = enableDragRotation(surface, model, () => !stopped && placement && root.visible)

  function removeRotationControl() {
    removeDrag()
    surface.hidden = true
  }

  function dispose() {
    if (!stopped) removeRotationControl()
    anchor?.delete()
    renderer.setAnimationLoop(null)
    renderer.dispose()
    reticle.geometry.dispose()
    reticle.material.dispose()
  }

  function stop() {
    if (stopped) return
    stopped = true
    removeRotationControl()
    if (session) session.end().catch(dispose)
  }

  function updatePlacement(time, frame, referenceSpace, viewer) {
    if (placement.jumped) return

    const cameraTracked = viewer && !viewer.emulatedPosition
    if (cameraTracked && placement.needsAnchor) {
      placement.needsAnchor = false
      if (typeof frame.createAnchor === 'function') {
        const currentPlacement = placement
        anchorRotation.setFromEuler(anchorAngles.set(0, root.rotation.y, 0))
        const transform = new XRRigidTransform(root.position, anchorRotation)
        frame.createAnchor(transform, referenceSpace).then(created => {
          if (stopped || placement !== currentPlacement) created.delete()
          else anchor = created
        }).catch(() => {})
      }
    }

    const pose = anchor && cameraTracked ? frame.getPose(anchor.anchorSpace, referenceSpace) : null
    if (!cameraTracked || (anchor && (!pose || pose.emulatedPosition))) {
      placement.recoverAt = Infinity
      root.visible = false
      onTracking(cameraTracked ? 'anchor-lost' : 'camera-lost')
      return
    }

    const position = pose?.transform.position ?? root.position
    cameraOffset.copy(position).sub(viewer.transform.position)
    if (time - placement.lastFrame < 150 && cameraOffset.distanceTo(previousOffset) > 0.45) {
      placement.jumped = true
      root.visible = false
      onTracking('jump')
      return
    }
    placement.lastFrame = time
    previousOffset.copy(cameraOffset)

    if (placement.recoverAt === Infinity) placement.recoverAt = time + 200
    root.visible = time >= placement.recoverAt
    if (root.visible && pose) {
      root.position.copy(position)
      anchorRotation.copy(pose.transform.orientation)
      root.rotation.y = anchorAngles.setFromQuaternion(anchorRotation).y
    }
    onTracking(root.visible ? 'tracked' : 'recovering')
  }

  function draw(time, frame) {
    if (!frame || stopped) return

    const referenceSpace = renderer.xr.getReferenceSpace()
    const viewer = frame.getViewerPose(referenceSpace)
    const tracked = Boolean(viewer && !viewer.emulatedPosition)

    if (placement) {
      updatePlacement(time, frame, referenceSpace, viewer)
    } else {
      canPlaceInFront = tracked
      if (tracked) {
        viewPosition.copy(viewer.transform.position)
        pointInFront.set(0, 0, -1.6).applyQuaternion(viewer.transform.orientation)
        pointInFront.add(viewPosition).y -= 0.15
      }

      const hits = frame.getHitTestResults(hitSource)
      const lowerHits = lowerHitSource ? frame.getHitTestResults(lowerHitSource) : []
      const poses = [...hits, ...lowerHits].map(hit => hit.getPose(referenceSpace))
      const pose = tracked && poses.find(candidate => {
        if (!candidate) return false
        return surfaceNormal.set(0, 1, 0).applyQuaternion(candidate.transform.orientation).y > 0.85
      })
      reticle.visible = Boolean(pose)
      if (pose) {
        reticle.position.copy(pose.transform.position)
        reticle.quaternion.copy(pose.transform.orientation)
      }
      const detail = `Точный трекинг: ${tracked ? 'да' : 'нет'}. Пересечений: ${hits.length + lowerHits.length}.`
      onPlacement(reticle.visible ? 'surface' : canPlaceInFront ? 'manual' : 'waiting', detail)
    }

    renderer.render(scene, camera)
  }

  async function start() {
    try {
      session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test', 'dom-overlay'],
        optionalFeatures: ['anchors'],
        domOverlay: { root: overlay }
      })
      session.addEventListener('end', () => {
        queueMicrotask(() => {
          dispose()
          if (!stopped) {
            stopped = true
            onExit()
          }
        })
      }, { once: true })

      if (stopped) {
        await session.end()
        return
      }

      onStatus(`WebXR запущен. Оверлей: ${session.domOverlayState?.type ?? 'нет'}.`)
      const viewer = await session.requestReferenceSpace('viewer')
      hitSource = await session.requestHitTestSource({ space: viewer })
      if (!stopped && typeof XRRay === 'function') {
        const offsetRay = new XRRay(undefined, { x: 0, y: -0.3, z: -1, w: 0 })
        lowerHitSource = await session.requestHitTestSource({ space: viewer, offsetRay }).catch(() => null)
      }
      if (stopped) return
      await renderer.xr.setSession(session)
      if (!stopped) renderer.setAnimationLoop(draw)
    } catch (error) {
      if (!session) dispose()
      if (stopped) return
      console.error(error)
      const message = error.name === 'NotAllowedError' || error.name === 'SecurityError'
        ? 'Chrome не разрешил запустить AR. Проверьте разрешения сайта и камеры.'
        : 'Не удалось открыть WebXR. Проверьте Chrome и сервисы Google Play для AR.'
      onExit(message)
    }
  }

  start()

  function place() {
    if (placement || (!reticle.visible && !canPlaceInFront)) return false
    root.position.copy(reticle.visible ? reticle.position : pointInFront)
    root.rotation.y = Math.atan2(viewPosition.x - root.position.x, viewPosition.z - root.position.z)
    root.visible = true
    surface.hidden = false
    placement = { needsAnchor: true, lastFrame: -Infinity, recoverAt: 0, jumped: false }
    reticle.visible = false
    return true
  }

  function reposition() {
    surface.hidden = true
    placement = undefined
    anchor?.delete()
    anchor = undefined
    canPlaceInFront = false
    root.visible = false
  }

  return { place, reposition, stop }
}
