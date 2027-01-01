import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { contactShadow, makeMaterial } from './materials.js'

export function mat(color, extras = {}) {
  return makeMaterial(color, extras)
}

export function wood(color, extras = {}) {
  return makeMaterial(color, { kind: 'wood', ...extras })
}

export function fabric(color) {
  return makeMaterial(color, { kind: 'fabric' })
}

export function plaster(color) {
  return makeMaterial(color, { kind: 'plaster' })
}

export function ceramic(color) {
  return makeMaterial(color, { kind: 'ceramic' })
}

export function metal(color) {
  return makeMaterial(color, { kind: 'metal' })
}

export function glass(opacity = 0.16) {
  return makeMaterial('#d7eef6', { kind: 'glass', opacity })
}

function glassPane(w, h, d, opacity = 0.16) {
  const pane = roundedBox(w, h, d, 0.01, glass(opacity))
  pane.castShadow = false
  pane.receiveShadow = false
  return pane
}

export function shadow(mesh) {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export function roundedBox(w, h, d, radius, material, segments = 3) {
  const r = Math.min(radius, w / 2, h / 2, d / 2)
  return shadow(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, r), material))
}

export function cyl(rt, rb, h, material, segs = 16) {
  return shadow(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material))
}

export function lathe(points, material, segs = 22) {
  const profile = points.map(([x, y]) => new THREE.Vector2(x, y))
  return shadow(new THREE.Mesh(new THREE.LatheGeometry(profile, segs), material))
}

export function sph(r, material, segs = 16) {
  return shadow(new THREE.Mesh(new THREE.SphereGeometry(r, segs, 12), material))
}

export function makeBed() {
  const g = new THREE.Group()
  const woodMat = wood('#d7b48a')
  const sheet = fabric('#f7efe6')
  const blanket = fabric('#e89aaa')
  const pillow = fabric('#fff7f2')
  const frame = roundedBox(2.15, 0.28, 3.15, 0.08, woodMat)
  frame.position.y = 0.22
  const mattress = roundedBox(2.02, 0.22, 3.0, 0.08, sheet)
  mattress.position.y = 0.44
  const cover = roundedBox(2.04, 0.1, 2.05, 0.06, blanket)
  cover.position.set(0, 0.58, 0.38)
  const p1 = roundedBox(0.78, 0.16, 0.46, 0.07, pillow)
  p1.position.set(-0.46, 0.62, -1.12)
  const p2 = roundedBox(0.78, 0.16, 0.46, 0.07, pillow)
  p2.position.set(0.46, 0.62, -1.12)
  const head = roundedBox(2.15, 0.95, 0.14, 0.06, woodMat)
  head.position.set(0, 0.78, -1.52)
  g.add(frame, mattress, cover, p1, p2, head, contactShadow(1.15, 0.08))
  return g
}

export function makeNightstand() {
  const g = new THREE.Group()
  const woodMat = wood('#c9a078')
  const body = roundedBox(0.62, 0.58, 0.52, 0.06, woodMat)
  body.position.y = 0.29
  const knob = sph(0.035, metal('#d8c08a'))
  knob.position.set(0, 0.3, 0.27)
  g.add(body, knob, contactShadow(0.36, 0.08))
  return g
}

export function makeLamp() {
  const g = new THREE.Group()
  const base = lathe([
    [0.0, 0.0],
    [0.12, 0.0],
    [0.13, 0.025],
    [0.08, 0.055],
    [0.035, 0.08],
    [0.0, 0.08],
  ], ceramic('#efe2cf'))
  const stem = cyl(0.022, 0.022, 0.28, metal('#cbb89a'))
  stem.position.y = 0.22
  const shade = lathe([
    [0.0, 0.0],
    [0.2, 0.0],
    [0.185, 0.04],
    [0.15, 0.18],
    [0.12, 0.22],
    [0.0, 0.22],
  ], mat('#f6d7a8', { emissive: 0xffc27a, emissiveIntensity: 0.55, roughness: 0.45 }))
  shade.position.y = 0.34
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.04, 0.02),
    new THREE.Vector3(0.08, 0.01, 0.1),
    new THREE.Vector3(0.16, 0.0, 0.16),
  ])
  const cord = shadow(new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 10, 0.008, 6, false), mat('#6b4a3a')))
  g.add(base, stem, shade, cord)
  return g
}

export function makeFloorLamp() {
  const g = makeLamp()
  g.scale.set(1.15, 2.1, 1.15)
  return g
}

export function makeDesk() {
  const g = new THREE.Group()
  const woodMat = wood('#c9956a')
  const top = roundedBox(1.9, 0.08, 0.78, 0.04, woodMat)
  top.position.y = 0.74
  const legL = roundedBox(0.08, 0.72, 0.08, 0.02, woodMat)
  legL.position.set(-0.84, 0.36, 0.28)
  const legR = legL.clone()
  legR.position.x = 0.84
  const legLb = legL.clone()
  legLb.position.z = -0.28
  const legRb = legR.clone()
  legRb.position.z = -0.28
  g.add(top, legL, legR, legLb, legRb, contactShadow(0.82, 0.07))
  return g
}

export function makeChair() {
  const g = new THREE.Group()
  const woodMat = wood('#b98462')
  const seat = roundedBox(0.52, 0.08, 0.5, 0.04, woodMat)
  seat.position.y = 0.42
  const back = roundedBox(0.52, 0.5, 0.08, 0.04, woodMat)
  back.position.set(0, 0.7, -0.21)
  for (const [x, z] of [[-0.2, 0.18], [0.2, 0.18], [-0.2, -0.18], [0.2, -0.18]]) {
    const leg = roundedBox(0.06, 0.4, 0.06, 0.02, woodMat)
    leg.position.set(x, 0.2, z)
    g.add(leg)
  }
  g.add(seat, back, contactShadow(0.3, 0.07))
  return g
}

export function makeWardrobe() {
  const g = new THREE.Group()
  const woodMat = wood('#c79a72')
  const body = roundedBox(1.35, 2.35, 0.62, 0.07, woodMat)
  body.position.y = 1.18
  const doorL = roundedBox(0.6, 2.1, 0.05, 0.03, wood('#d8b089'))
  doorL.position.set(-0.32, 1.18, 0.32)
  const doorR = doorL.clone()
  doorR.position.x = 0.32
  g.add(body, doorL, doorR, contactShadow(0.7, 0.08))
  return g
}

export function makeDresser() {
  const g = new THREE.Group()
  const woodMat = wood('#c79a72')
  const body = roundedBox(1.5, 0.95, 0.58, 0.06, woodMat)
  body.position.y = 0.48
  g.add(body)
  for (let i = 0; i < 3; i += 1) {
    const drawer = roundedBox(1.32, 0.22, 0.04, 0.03, wood('#d8b089'))
    drawer.position.set(0, 0.22 + i * 0.26, 0.3)
    g.add(drawer)
  }
  g.add(contactShadow(0.74, 0.07))
  return g
}

export function makeBookshelf() {
  const g = new THREE.Group()
  const woodMat = wood('#c08a62')
  const body = roundedBox(1.15, 2.15, 0.38, 0.05, woodMat)
  body.position.y = 1.08
  g.add(body)
  const colors = ['#e07a7a', '#7aa2e0', '#e0c36a', '#7ac48a', '#d08ad0']
  for (let row = 0; row < 4; row += 1) {
    const shelf = roundedBox(1.05, 0.04, 0.34, 0.01, wood('#a87450'))
    shelf.position.set(0, 0.28 + row * 0.48, 0.02)
    g.add(shelf)
    for (let i = 0; i < 5; i += 1) {
      const book = roundedBox(0.12, 0.32 + (i % 3) * 0.04, 0.22, 0.02, mat(colors[(row + i) % colors.length]))
      book.position.set(-0.4 + i * 0.18, 0.46 + row * 0.48, 0.04)
      g.add(book)
    }
  }
  g.add(contactShadow(0.58, 0.07))
  return g
}

export function makePlant(tall = false) {
  const g = new THREE.Group()
  const pot = lathe([
    [0.0, 0.0],
    [0.12, 0.0],
    [0.145, 0.04],
    [0.16, 0.16],
    [0.17, 0.22],
    [0.14, 0.22],
    [0.0, 0.2],
  ], ceramic(tall ? '#d9c4a0' : '#e8b089'))
  g.add(pot)
  const leaf = mat('#5ea36a')
  const n = tall ? 7 : 5
  for (let i = 0; i < n; i += 1) {
    const blade = sph(tall ? 0.16 : 0.13, leaf)
    const a = (i / n) * Math.PI * 2
    blade.position.set(Math.cos(a) * 0.12, (tall ? 0.55 : 0.38) + (i % 2) * 0.08, Math.sin(a) * 0.12)
    blade.scale.set(1, tall ? 1.4 : 1.1, 0.7)
    g.add(blade)
  }
  g.add(contactShadow(tall ? 0.26 : 0.22, 0.08))
  return g
}

export function makeRug() {
  const rug = shadow(new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 0.04, 28),
    fabric('#d9a3b0'),
  ))
  rug.position.y = 0.02
  const inner = shadow(new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 0.045, 24),
    fabric('#f0d0c4'),
  ))
  inner.position.y = 0.025
  const g = new THREE.Group()
  g.add(rug, inner, contactShadow(1.05, 0.05))
  return g
}

export function makePainting(hue = '#8fb7d9') {
  const g = new THREE.Group()
  const frame = roundedBox(0.62, 0.48, 0.05, 0.02, wood('#c9a078'))
  const art = roundedBox(0.5, 0.36, 0.02, 0.01, mat(hue))
  art.position.z = 0.03
  g.add(frame, art)
  return g
}

export function makeCabinet() {
  const g = new THREE.Group()
  const woodMat = wood('#c4a484')
  const post = (x, z) => {
    const p = roundedBox(0.045, 1.78, 0.045, 0.015, woodMat)
    p.position.set(x, 0.92, z)
    return p
  }
  const top = roundedBox(0.92, 0.07, 0.46, 0.03, woodMat)
  top.position.y = 1.8
  const base = roundedBox(0.92, 0.1, 0.46, 0.03, woodMat)
  base.position.y = 0.08
  const shelf = roundedBox(0.78, 0.03, 0.34, 0.01, wood('#d8c0a4'))
  shelf.position.y = 0.92
  const paneFront = glassPane(0.78, 1.52, 0.012, 0.1)
  paneFront.position.set(0, 0.98, 0.2)
  const paneBack = glassPane(0.78, 1.52, 0.012, 0.08)
  paneBack.position.set(0, 0.98, -0.2)
  const paneSide = glassPane(0.012, 1.52, 0.34, 0.1)
  paneSide.position.set(0.42, 0.98, 0)
  const paneSideL = glassPane(0.012, 1.52, 0.34, 0.1)
  paneSideL.position.set(-0.42, 0.98, 0)
  const cake = cyl(0.16, 0.16, 0.12, ceramic('#f2c1d0'))
  cake.position.set(0, 0.22, 0.02)
  const jar = cyl(0.08, 0.08, 0.16, ceramic('#efe6d6'))
  jar.position.set(0.16, 1.04, 0)
  g.add(
    post(-0.42, -0.2), post(0.42, -0.2), post(-0.42, 0.2), post(0.42, 0.2),
    top, base, shelf, paneFront, paneBack, paneSide, paneSideL, cake, jar,
    contactShadow(0.4, 0.07),
  )
  return g
}

export function makeSofa() {
  const g = new THREE.Group()
  const cloth = fabric('#c97b86')
  const seat = roundedBox(1.7, 0.38, 0.78, 0.1, cloth)
  seat.position.y = 0.32
  const back = roundedBox(1.7, 0.55, 0.18, 0.08, cloth)
  back.position.set(0, 0.7, -0.3)
  g.add(seat, back, contactShadow(0.86, 0.07))
  return g
}

export function makeTable() {
  const g = new THREE.Group()
  const woodMat = wood('#c9956a')
  const top = roundedBox(1.15, 0.08, 0.7, 0.04, woodMat)
  top.position.y = 0.42
  g.add(top)
  for (const [x, z] of [[-0.46, 0.24], [0.46, 0.24], [-0.46, -0.24], [0.46, -0.24]]) {
    const leg = roundedBox(0.07, 0.4, 0.07, 0.02, woodMat)
    leg.position.set(x, 0.2, z)
    g.add(leg)
  }
  return g
}

export function makeMirror() {
  const g = new THREE.Group()
  const frame = roundedBox(0.55, 1.35, 0.06, 0.04, mat('#c9a078'))
  frame.position.y = 0.7
  const glass = roundedBox(0.42, 1.18, 0.02, 0.02, mat('#d5e7ef', { roughness: 0.15, metalness: 0.3 }))
  glass.position.set(0, 0.7, 0.03)
  g.add(frame, glass)
  return g
}

export function makeChest() {
  const box = roundedBox(0.7, 0.42, 0.46, 0.05, mat('#b9844f'))
  box.position.y = 0.21
  const g = new THREE.Group()
  g.add(box)
  return g
}

export function makeHat(color = '#c9843a') {
  const g = new THREE.Group()
  const cloth = mat(color, { roughness: 0.84 })
  const brim = lathe([
    [0.0, 0.0],
    [0.22, 0.0],
    [0.22, 0.018],
    [0.12, 0.022],
    [0.0, 0.022],
  ], cloth, 20)
  const crown = lathe([
    [0.0, 0.0],
    [0.145, 0.0],
    [0.135, 0.12],
    [0.11, 0.16],
    [0.0, 0.17],
  ], cloth, 20)
  crown.position.y = 0.02
  g.add(brim, crown)
  return g
}

export function makeGlasses() {
  const g = new THREE.Group()
  const rim = mat('#5a4030')
  const l = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 8, 16), rim)
  l.position.x = -0.08
  const r = l.clone()
  r.position.x = 0.08
  g.add(l, r)
  return g
}

export function makeDrink(color = '#f3e2c4') {
  const g = new THREE.Group()
  const cup = lathe([
    [0.0, 0.0],
    [0.055, 0.0],
    [0.062, 0.03],
    [0.07, 0.16],
    [0.074, 0.18],
    [0.06, 0.18],
    [0.0, 0.16],
  ], ceramic(color))
  g.add(cup)
  return g
}

export function makeCake() {
  const g = new THREE.Group()
  const base = cyl(0.14, 0.14, 0.1, mat('#f0c2a0'), 16)
  base.position.y = 0.05
  const frost = cyl(0.145, 0.145, 0.04, mat('#f7d6e0'), 16)
  frost.position.y = 0.12
  g.add(base, frost)
  return g
}

export function makeProp() {
  const box = roundedBox(0.16, 0.12, 0.16, 0.03, mat('#e2c08a'))
  box.position.y = 0.06
  const g = new THREE.Group()
  g.add(box)
  return g
}

export function makeBackpack() {
  const body = roundedBox(0.28, 0.36, 0.16, 0.05, mat('#6d8fbf'))
  body.position.y = 0.18
  const g = new THREE.Group()
  g.add(body)
  return g
}

export function makeWateringCan() {
  const g = new THREE.Group()
  const body = cyl(0.1, 0.12, 0.16, mat('#8fbf9a'))
  body.position.y = 0.08
  g.add(body)
  return g
}

export function makeBook() {
  const book = roundedBox(0.22, 0.04, 0.3, 0.01, mat('#d97b6a'))
  book.position.y = 0.02
  const g = new THREE.Group()
  g.add(book)
  return g
}

export function makeStandin(label) {
  const g = new THREE.Group()
  const box = roundedBox(0.34, 0.34, 0.34, 0.05, mat('#c9b7a4'))
  box.position.y = 0.17
  g.add(box)
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#2a1c28'
  ctx.fillRect(0, 0, 256, 64)
  ctx.fillStyle = '#f6ebd4'
  ctx.font = '22px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(String(label || 'Item').slice(0, 18), 128, 40)
  const tex = new THREE.CanvasTexture(canvas)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }))
  sprite.scale.set(0.7, 0.18, 1)
  sprite.position.y = 0.46
  g.add(sprite)
  return g
}

export function makeStringLights(width = 3.4) {
  const g = new THREE.Group()
  const cordMat = mat('#6b4a3a')
  const pts = []
  const bulbs = []
  for (let i = 0; i <= 10; i += 1) {
    const t = i / 10
    const x = -width / 2 + t * width
    const y = Math.sin(t * Math.PI) * 0.18
    pts.push(new THREE.Vector3(x, y, 0))
    if (i > 0 && i < 10) {
      const bulb = sph(0.07, mat('#ffe2a8', { emissive: 0xffc978, emissiveIntensity: 1.45, roughness: 0.34 }))
      bulb.position.set(x, y - 0.06, 0)
      bulbs.push(bulb)
      g.add(bulb)
    }
  }
  const curve = new THREE.CatmullRomCurve3(pts)
  const tube = shadow(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.012, 6, false), cordMat))
  g.add(tube)
  g.userData.bulbs = bulbs
  return g
}

export function makeWindow() {
  const g = new THREE.Group()
  const frame = roundedBox(1.7, 1.45, 0.1, 0.04, wood('#f3e6d6'))
  // Frame is a solid slab, so scenery and glass sit on its room-facing face.
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 1.16),
    new THREE.MeshBasicMaterial({ color: '#5d86a8' }),
  )
  sky.position.z = 0.056
  const hill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.4),
    new THREE.MeshBasicMaterial({ color: '#eef4fa' }),
  )
  hill.position.set(0, -0.36, 0.058)
  const drift = new THREE.Mesh(
    new THREE.CircleGeometry(0.26, 16),
    new THREE.MeshBasicMaterial({ color: '#f7fbff' }),
  )
  drift.position.set(-0.28, -0.3, 0.06)
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.46, 1.2),
    new THREE.MeshBasicMaterial({
      color: '#d7eef6',
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    }),
  )
  pane.position.z = 0.064
  const mullionV = roundedBox(0.04, 1.2, 0.03, 0.01, wood('#f3e6d6'))
  mullionV.position.z = 0.078
  const mullionH = roundedBox(1.46, 0.04, 0.03, 0.01, wood('#f3e6d6'))
  mullionH.position.z = 0.078
  const curtainL = roundedBox(0.38, 1.5, 0.08, 0.04, fabric('#f0b7c4'))
  curtainL.name = 'curtainL'
  curtainL.position.set(-0.78, -0.02, 0.1)
  const curtainR = curtainL.clone()
  curtainR.name = 'curtainR'
  curtainR.position.x = 0.78
  g.add(frame, sky, hill, drift, pane, mullionV, mullionH, curtainL, curtainR)
  return g
}

export function furnitureContact(radius = 0.45) {
  return contactShadow(radius, 0.08)
}

export function makeAvatarSprite(texture) {
  const g = new THREE.Group()
  const matSprite = new THREE.SpriteMaterial({ map: texture, transparent: true })
  const sprite = new THREE.Sprite(matSprite)
  sprite.scale.set(0.62, 0.62, 1)
  sprite.position.y = 0.4
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }),
  )
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.03
  g.add(blob, sprite)
  g.userData.sprite = sprite
  return g
}

export function makeFallbackAvatar() {
  const g = new THREE.Group()
  const body = sph(0.28, mat('#f0c7a0'))
  body.position.y = 0.55
  body.scale.set(1, 1.15, 0.9)
  const head = sph(0.22, mat('#f6d7b8'))
  head.position.y = 0.98
  g.add(body, head)
  return g
}
