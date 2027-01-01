import * as THREE from 'three'

const SLIME_MATERIALS = new Set(['Air', 'Depth', 'Syrup', 'Film', 'Glass', 'Glint', 'Jelly', 'Pearl'])

const RANGES = {
  wood: [0.65, 0.8],
  plaster: [0.85, 0.95],
  fabric: [0.8, 0.95],
  metal: [0.28, 0.48],
  glass: [0.06, 0.18],
  ceramic: [0.32, 0.55],
  organic: [0.62, 0.86],
  plain: [0.55, 0.9],
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function belongsToSlime(node) {
  let current = node
  while (current) {
    if (current.userData && (current.userData.slime || current.userData.slimePending)) return true
    current = current.parent
  }
  return false
}

function surfaceOf(node, material) {
  if (material.userData && material.userData.surface) return material.userData.surface
  const name = `${node.name || ''} ${material.name || ''}`.toLowerCase()
  if (material.transparent && (material.opacity ?? 1) < 0.55) return 'glass'
  if (name.includes('glass') || name.includes('window')) return 'glass'
  if ((material.metalness ?? 0) >= 0.45 || name.includes('metal') || name.includes('iron')) return 'metal'
  if (material.isMeshPhysicalMaterial && (material.sheen ?? 0) > 0) return 'fabric'
  if (name.includes('fabric') || name.includes('cloth') || name.includes('curtain') || name.includes('blanket') || name.includes('rug')) return 'fabric'
  if (name.includes('plaster') || name.includes('wall') || name.includes('concrete')) return 'plaster'
  if (name.includes('wood') || name.includes('floor') || name.includes('desk') || name.includes('shelf')) return 'wood'
  if (name.includes('screen') || name.includes('display')) return 'screen'
  return 'plain'
}

function tuneScreen(material) {
  if (!material.emissive) material.emissive = new THREE.Color(0x000000)
  if ((material.emissiveIntensity ?? 0) < 0.15) {
    material.emissive.set('#9eb7c8')
    material.emissiveIntensity = 0.22
  }
  material.roughness = clamp(material.roughness ?? 0.4, 0.28, 0.5)
  material.metalness = Math.min(material.metalness ?? 0.1, 0.2)
  material.envMapIntensity = 0.28
}

export function normalizeMaterial(node, material) {
  if (!material || !material.isMaterial) return
  if (belongsToSlime(node) || SLIME_MATERIALS.has(material.name)) return
  if (material.userData && material.userData.lightingNormalized) return

  const surface = surfaceOf(node, material)
  if (surface === 'screen') {
    tuneScreen(material)
  } else if (typeof material.roughness === 'number') {
    const range = RANGES[surface] || RANGES.plain
    // Keep the authored response, then clamp it so highlights stay controlled.
    material.roughness = clamp(material.roughness, range[0], range[1])
  }

  if (surface === 'metal') {
    material.metalness = clamp(material.metalness ?? 0.7, 0.55, 0.86)
    material.envMapIntensity = 0.46
  } else if (surface === 'glass') {
    material.transparent = true
    material.envMapIntensity = 0.5
    material.depthWrite = false
  } else if (surface === 'fabric') {
    material.metalness = 0
    material.envMapIntensity = 0.22
  } else if (surface === 'plaster') {
    material.metalness = 0
    material.envMapIntensity = 0.16
  } else if (surface === 'wood') {
    material.metalness = Math.min(material.metalness ?? 0.02, 0.06)
    material.envMapIntensity = 0.24
  } else if (surface !== 'screen') {
    material.envMapIntensity = Math.min(material.envMapIntensity ?? 0.28, 0.34)
  }

  material.userData.lightingNormalized = true
  material.needsUpdate = true
}

export function normalizeMaterials(root) {
  if (!root) return
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return
    const list = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of list) normalizeMaterial(node, material)
  })
}
