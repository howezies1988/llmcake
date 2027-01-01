// Simple walkable floor with furniture boxes. Shared by both character families.

export const ROOM_BOUNDS = { minX: -2.85, maxX: 2.85, minZ: -2.85, maxZ: 2.85 }

export const FURNITURE_BOXES = [
  { minX: -1.05, maxX: 1.3, minZ: -3.2, maxZ: 0.15 }, // bed
  { minX: -1.85, maxX: -1.05, minZ: -2.9, maxZ: -2.2 },
  { minX: 1.35, maxX: 2.15, minZ: -2.9, maxZ: -2.2 },
  { minX: -3.3, maxX: -2.25, minZ: -2.5, maxZ: -0.9 }, // wardrobe
  { minX: -3.3, maxX: -2.25, minZ: 0.05, maxZ: 1.15 }, // bookshelf
  { minX: -2.7, maxX: -1.55, minZ: 0.7, maxZ: 2.45 }, // desk
  { minX: -1.6, maxX: -0.9, minZ: 1.2, maxZ: 1.95 }, // chair
  { minX: 1.75, maxX: 3.3, minZ: -2.75, maxZ: -1.95 }, // dresser
  { minX: 2.55, maxX: 3.4, minZ: -0.85, maxZ: 0.2 }, // cabinet
  { minX: 2.15, maxX: 2.9, minZ: 2.5, maxZ: 3.2 },
  { minX: -3.25, maxX: -2.45, minZ: 2.5, maxZ: 3.25 },
  { minX: 1.35, maxX: 3.15, minZ: 0.85, maxZ: 2.45 }, // reading corner
  { minX: -1.35, maxX: 1.35, minZ: -3.35, maxZ: -2.95 }, // string-light posts behind the bed
]

export function inBounds(x, z, bounds = ROOM_BOUNDS) {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ
}

export function hitsFurniture(x, z, radius = 0.28, boxes = FURNITURE_BOXES) {
  for (const box of boxes) {
    if (x + radius > box.minX && x - radius < box.maxX && z + radius > box.minZ && z - radius < box.maxZ) {
      return true
    }
  }
  return false
}

export function isWalkable(x, z, radius = 0.28) {
  return inBounds(x, z) && !hitsFurniture(x, z, radius)
}

export function nearestWalkable(x, z, radius = 0.28) {
  if (isWalkable(x, z, radius)) return { x, z }
  for (let ring = 1; ring <= 10; ring += 1) {
    const step = 0.18 * ring
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2
      const nx = x + Math.cos(a) * step
      const nz = z + Math.sin(a) * step
      if (isWalkable(nx, nz, radius)) return { x: nx, z: nz }
    }
  }
  return { x: 0.2, z: 1.6 }
}

export function pickWanderTarget(rng = Math.random, radius = 0.28) {
  for (let i = 0; i < 40; i += 1) {
    const x = ROOM_BOUNDS.minX + rng() * (ROOM_BOUNDS.maxX - ROOM_BOUNDS.minX)
    const z = ROOM_BOUNDS.minZ + rng() * (ROOM_BOUNDS.maxZ - ROOM_BOUNDS.minZ)
    if (isWalkable(x, z, radius)) return { x, z }
  }
  return { x: 0.15, z: 1.55 }
}

export function stepToward(from, to, speed, dt) {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const dist = Math.hypot(dx, dz)
  if (dist < 0.04) return { x: to.x, z: to.z, arrived: true, yaw: from.yaw || 0 }
  const travel = Math.min(dist, speed * dt)
  const x = from.x + (dx / dist) * travel
  const z = from.z + (dz / dist) * travel
  const yaw = Math.atan2(dx, dz)
  if (!isWalkable(x, z)) {
    return { x: from.x, z: from.z, arrived: true, yaw }
  }
  return { x, z, arrived: travel >= dist - 0.001, yaw }
}
