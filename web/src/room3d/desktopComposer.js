import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'

function supportsMsaa(renderer) {
  const gl = renderer.getContext()
  return Boolean(gl && gl.getParameter && (renderer.capabilities.isWebGL2 || gl.SAMPLES))
}

export function createDesktopComposer({ renderer, scene, camera, visual }) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const samples = supportsMsaa(renderer) ? 4 : 0
  const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
    type: THREE.HalfFloatType,
    samples,
  })
  const composer = new EffectComposer(renderer, target)
  composer.addPass(new RenderPass(scene, camera))
  const scale = visual.ssaoScale ?? 0.5
  const ssao = new SSAOPass(
    scene,
    camera,
    Math.max(1, Math.floor(size.x * scale)),
    Math.max(1, Math.floor(size.y * scale)),
    visual.ssaoSamples ?? 8,
  )
  ssao.kernelRadius = visual.ssaoKernelRadius
  ssao.minDistance = visual.ssaoMinDistance
  ssao.maxDistance = visual.ssaoMaxDistance
  ssao.output = SSAOPass.OUTPUT.Default
  composer.addPass(ssao)
  if (!samples) composer.addPass(new SMAAPass())
  composer.addPass(new OutputPass())
  const renderPath = samples ? 'composer-ssao-msaa4-output' : 'composer-ssao-smaa-output'

  return {
    composer,
    renderPath,
    resize(width, height) {
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(width, height)
      const buffer = renderer.getDrawingBufferSize(new THREE.Vector2())
      ssao.setSize(
        Math.max(1, Math.floor(buffer.x * scale)),
        Math.max(1, Math.floor(buffer.y * scale)),
      )
    },
    dispose() {
      composer.dispose()
    },
  }
}
