// Pure-JS ISO/IEC 18004 QR Code generator (Byte mode, Error Correction Level L, Versions 1-18).
// Zero external dependencies so check-deps.sh stays green.

// Capacity in bytes for Level L, Byte mode (index = version 1..18)
const BYTE_CAP_L = [
  0, 17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520, 586, 644, 718,
]

// Total codewords per version (1..18)
const TOTAL_CW = [
  0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733, 815, 901,
]

// EC codewords per block and block structure for Level L (versions 1..18)
// [ecPerBlock, group1Blocks, group1DataCW, group2Blocks, group2DataCW]
const EC_BLOCKS_L = [
  null,
  [7, 1, 19, 0, 0],
  [10, 1, 34, 0, 0],
  [15, 1, 55, 0, 0],
  [20, 1, 80, 0, 0],
  [26, 1, 108, 0, 0],
  [18, 2, 68, 0, 0],
  [20, 2, 78, 0, 0],
  [24, 2, 97, 0, 0],
  [30, 2, 116, 0, 0],
  [18, 2, 68, 2, 69],
  [20, 4, 81, 0, 0],
  [24, 2, 92, 2, 93],
  [26, 4, 107, 0, 0],
  [30, 3, 115, 1, 116],
  [22, 5, 87, 1, 88],
  [24, 5, 98, 1, 99],
  [28, 1, 107, 5, 108],
  [30, 5, 120, 1, 121],
]

// Alignment pattern centers per version (1..18)
const ALIGN_POS = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
]

// GF(256) tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree) {
  let poly = [1]
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0)
    const factor = GF_EXP[i]
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], factor)
    }
    poly = next
  }
  return poly
}

function rsComputeEC(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount)
  const res = new Uint8Array(ecCount)
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ res[0]
    for (let j = 0; j < ecCount - 1; j += 1) res[j] = res[j + 1]
    res[ecCount - 1] = 0
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        res[j] ^= gfMul(gen[j + 1], factor)
      }
    }
  }
  return res
}

function chooseVersion(byteLen) {
  for (let v = 1; v < BYTE_CAP_L.length; v += 1) {
    if (byteLen <= BYTE_CAP_L[v]) return v
  }
  return -1
}

function buildCodewords(bytes, version) {
  const [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = EC_BLOCKS_L[version]
  const totalData = g1Blocks * g1Data + g2Blocks * g2Data
  const bits = []
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1)
  }

  // Byte mode indicator 0100
  pushBits(0b0100, 4)
  // Character count indicator (8 bits for v1-9, 16 bits for v10-26)
  pushBits(bytes.length, version <= 9 ? 8 : 16)
  for (let i = 0; i < bytes.length; i += 1) pushBits(bytes[i], 8)

  // Terminator (up to 4 zeros)
  const maxBits = totalData * 8
  const termLen = Math.min(4, maxBits - bits.length)
  for (let i = 0; i < termLen; i += 1) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const dataCW = new Uint8Array(totalData)
  const usedBytes = bits.length / 8
  for (let i = 0; i < usedBytes; i += 1) {
    let b = 0
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i * 8 + j]
    dataCW[i] = b
  }
  const padBytes = [0xec, 0x11]
  for (let i = usedBytes; i < totalData; i += 1) {
    dataCW[i] = padBytes[(i - usedBytes) % 2]
  }

  // Split into blocks & compute RS EC
  const dataBlocks = []
  const ecBlocks = []
  let offset = 0
  for (let i = 0; i < g1Blocks; i += 1) {
    const blk = dataCW.subarray(offset, offset + g1Data)
    dataBlocks.push(blk)
    ecBlocks.push(rsComputeEC(blk, ecPerBlock))
    offset += g1Data
  }
  for (let i = 0; i < g2Blocks; i += 1) {
    const blk = dataCW.subarray(offset, offset + g2Data)
    dataBlocks.push(blk)
    ecBlocks.push(rsComputeEC(blk, ecPerBlock))
    offset += g2Data
  }

  const out = new Uint8Array(TOTAL_CW[version])
  let pos = 0
  const maxDataLen = Math.max(g1Data, g2Data)
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < dataBlocks.length; b += 1) {
      if (i < dataBlocks[b].length) out[pos++] = dataBlocks[b][i]
    }
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (let b = 0; b < ecBlocks.length; b += 1) {
      out[pos++] = ecBlocks[b][i]
    }
  }
  return out
}

function bchFormatBits(ecLevelBits, maskPattern) {
  const data = (ecLevelBits << 3) | maskPattern
  let rem = data
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  }
  return ((data << 10) | rem) ^ 0x5412
}

function bchVersionBits(version) {
  let rem = version
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  }
  return (version << 12) | rem
}

export function generateQrMatrix(text) {
  const bytes = new globalThis.TextEncoder().encode(String(text || ''))
  const version = chooseVersion(bytes.length)
  if (version < 0) return null

  const size = version * 4 + 17
  const modules = Array.from({ length: size }, () => new Uint8Array(size))
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size))

  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return
    modules[r][c] = dark ? 1 : 0
    isFunc[r][c] = 1
  }

  // Finder patterns + separators
  const drawFinder = (top, left) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r
        const cc = left + c
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4
        setFunc(rr, cc, inOuter && (onBorder || inCenter))
      }
    }
  }
  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0)
    setFunc(i, 6, i % 2 === 0)
  }

  // Alignment patterns
  const centers = ALIGN_POS[version]
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      const cr = centers[i]
      const cc = centers[j]
      if (isFunc[cr][cc]) continue
      for (let r = -2; r <= 2; r += 1) {
        for (let c = -2; c <= 2; c += 1) {
          const dist = Math.max(Math.abs(r), Math.abs(c))
          setFunc(cr + r, cc + c, dist !== 1)
        }
      }
    }
  }

  // Dark module
  setFunc(size - 8, 8, true)

  // Reserve format info
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      isFunc[8][i] = 1
      isFunc[i][8] = 1
    }
  }
  for (let i = size - 8; i < size; i += 1) {
    isFunc[8][i] = 1
    isFunc[i][8] = 1
  }

  // Version info for v >= 7
  if (version >= 7) {
    const vBits = bchVersionBits(version)
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) === 1
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      setFunc(a, b, dark)
      setFunc(b, a, dark)
    }
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const codewords = buildCodewords(bytes, version)
  let bitIdx = 0
  const totalBits = codewords.length * 8
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert += 1) {
      const upward = ((right + 1) & 2) === 0
      const r = upward ? size - 1 - vert : vert
      for (let j = 0; j < 2; j += 1) {
        const c = right - j
        if (isFunc[r][c]) continue
        let dark = false
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1
          bitIdx += 1
        }
        // Apply mask pattern 0: (r + c) % 2 === 0
        if ((r + c) % 2 === 0) dark = !dark
        modules[r][c] = dark ? 1 : 0
      }
    }
  }

  // Write format bits for Level L (01) + Mask 0 (000)
  const fmt = bchFormatBits(0b01, 0)
  for (let i = 0; i <= 5; i += 1) setFunc(8, i, ((fmt >>> i) & 1) === 1)
  setFunc(8, 7, ((fmt >>> 6) & 1) === 1)
  setFunc(8, 8, ((fmt >>> 7) & 1) === 1)
  setFunc(7, 8, ((fmt >>> 8) & 1) === 1)
  for (let i = 9; i < 15; i += 1) setFunc(14 - i, 8, ((fmt >>> i) & 1) === 1)
  for (let i = 0; i < 8; i += 1) setFunc(size - 1 - i, 8, ((fmt >>> i) & 1) === 1)
  for (let i = 8; i < 15; i += 1) setFunc(8, size - 15 + i, ((fmt >>> i) & 1) === 1)

  return { size, version, modules }
}

export function generateQrSvg(text, { darkColor = '#2a1b2e', lightColor = '#fffaf3', margin = 4 } = {}) {
  const qr = generateQrMatrix(text)
  if (!qr) return null
  const dim = qr.size + margin * 2
  const parts = []
  for (let r = 0; r < qr.size; r += 1) {
    for (let c = 0; c < qr.size; c += 1) {
      if (qr.modules[r][c]) {
        parts.push(`M${c + margin},${r + margin}h1v1h-1z`)
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="Transfer QR code"><rect width="${dim}" height="${dim}" fill="${lightColor}"/><path d="${parts.join('')}" fill="${darkColor}"/></svg>`
}
