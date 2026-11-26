import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from './assets/VITTSJO-AR.glb?url'
import { fps, floorFrame, steps } from './steps.js'

const orange = new THREE.Color(0xffa332)
const seatMaterial = new THREE.MeshBasicMaterial({
  color: 0x00ecff, side: THREE.DoubleSide, depthTest: false, depthWrite: false
})
const halo = new THREE.RingGeometry(0.010, 0.014, 32).rotateX(-Math.PI / 2)

function attachGuides(scene) {
  const guides = new Map()
  function guide(name, step) {
    const anchor = scene.getObjectByName(name)
    const ring = new THREE.Mesh(halo, seatMaterial)
    ring.renderOrder = 10
    ring.visible = false
    anchor.add(ring)
    guides.set(ring, step)
  }
  for (let i = 1; i <= 4; i++) {
    guide('tab_' + i, 1)
    guide('mouth_' + i, 1)
  }
  for (let step = 2; step <= 5; step++) {
    for (const id of steps[step].parts) {
      const { target, receiver } = scene.getObjectByName(id).userData
      if (target) guide(target, step)
      if (receiver) guide(receiver, step)
    }
  }
  for (const pad of steps[5].parts) guide(pad, 6)
  return guides
}

export function prepareAssembly({ scene, animations }) {
  const mixer = new THREE.AnimationMixer(scene)
  const action = mixer.clipAction(animations[0])
  action.setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  const meshes = []
  const activeMaterials = new Map()
  for (const [index, step] of steps.entries()) {
    for (const id of step.parts) {
      const part = scene.getObjectByName(id)
      part.traverse(mesh => {
        if (!mesh.isMesh) return
        const original = mesh.material
        if (original.transmission > 0) {
          // Video is behind the transparent canvas, outside the transmission buffer.
          original.transmission = 0
          original.transparent = true
          if (id === 'glass') {
            const polishedEdge = original.name.includes('Polished glass edge')
            original.color.setHex(polishedEdge ? 0x396664 : 0xa1c8c6)
            original.opacity = polishedEdge ? 0.76 : 0.28
          } else {
            original.color.setHex(0x9caeac)
            original.opacity = 0.55
          }
          original.depthWrite = false
        }
        mesh.castShadow = !original.transparent
        mesh.receiveShadow = !original.transparent
        if (!activeMaterials.has(original)) {
          const lit = original.clone()
          lit.color.lerp(orange, 0.8)
          lit.emissive.copy(orange)
          lit.emissiveIntensity = original.transparent ? 0.38 : 0.55
          if (original.transparent) lit.opacity = Math.max(original.opacity, 0.32)
          activeMaterials.set(original, lit)
        }
        meshes.push({ mesh, original, lit: activeMaterials.get(original), index })
      })
    }
  }
  const guides = attachGuides(scene)
  let highlighted
  function showFrame(frame, step) {
    // Local action time supports seeking backward, including after reaching the last frame.
    action.paused = false
    action.time = Math.min(frame / fps, action.getClip().duration)
    mixer.update(0)
    if (step === highlighted) return
    highlighted = step
    for (const item of meshes) item.mesh.material = item.index === step ? item.lit : item.original
    for (const [ring, index] of guides) ring.visible = index === step
  }
  showFrame(floorFrame, 0)
  const root = new THREE.Group()
  root.add(scene)
  return { root, showFrame }
}

export async function loadAssembly(status) {
  status.hidden = false
  status.textContent = 'Загружаем модель VITTSJÖ…'
  try {
    const assembly = prepareAssembly(await new GLTFLoader().loadAsync(modelUrl))
    status.textContent = ''
    status.hidden = true
    return assembly
  } catch (error) {
    status.textContent = 'Не удалось загрузить модель VITTSJÖ. Обновите страницу, чтобы попробовать снова.'
    throw error
  }
}
export function lightScene(scene) {
  scene.add(new THREE.HemisphereLight(0xfff5de, 0x7d836e, 2.5))
  const sun = new THREE.DirectionalLight(0xfff5e5, 2.7)
  sun.position.set(-2, 4, 3)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = -2
  sun.shadow.camera.right = 2
  sun.shadow.camera.top = 2
  sun.shadow.camera.bottom = -2
  sun.shadow.normalBias = 0.012
  scene.add(sun)
}
