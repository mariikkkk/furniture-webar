import manifest from './assets/VITTSJO-assembly.json'

const captions = [
  ['Рамы и обод', 'Совместите четыре кронштейна с торцами ножек.'],
  ['116654 / 114676', '4 коротких боковых винта'],
  ['122158 / 143131', '4 регулируемые опоры'],
  ['117494', '4 самореза нижней полки'],
  ['107091 / 123741', '6 подкладок на обод'],
  ['Закалённое стекло', '6 точек опоры']
]

export const fps = manifest.animation.fps
export const floorFrame = manifest.animation.floor_frame
export const steps = [
  { title: 'Журнальный стол IKEA VITTSJÖ', text: 'Все 23 детали разложены на полу. Нажмите «Далее», чтобы начать сборку с обода и двух рам.', parts: [] },
  ...manifest.steps.map(({ title, instruction, frames, parts }, i) => ({
    title, text: instruction, frames, parts,
    hardware: { code: captions[i][0], text: captions[i][1] }
  }))
]
