// Pure Web Audio API 8-bit chiptune Jukebox & SFX engine.
// Zero external audio assets — 12 original tracks using a square/pulse lead,
// square harmony/arpeggio, triangle bass, and filtered white-noise percussion.
//
// Patterns are space-separated 16th-note steps:
//   "D4"  trigger note      "."  rest      "-"  tie (hold the previous note)
// Drums: 0 rest · 1 kick · 2 snare · 3 closed hat · 4 open hat · 5 kick+hat · 6 snare+hat

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const freqCache = new Map()

export function noteFreq(name) {
  if (!name || name === '.' || name === '-') return 0
  if (freqCache.has(name)) return freqCache.get(name)
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name)
  if (!m) return 0
  let semi = NOTE_INDEX[m[1]]
  if (m[2] === '#') semi += 1
  if (m[2] === 'b') semi -= 1
  const midi = (Number(m[3]) + 1) * 12 + semi
  const f = 440 * Math.pow(2, (midi - 69) / 12)
  freqCache.set(name, f)
  return f
}

function steps(str) {
  return str.trim().split(/\s+/)
}

const K = 1
const S = 2
const H = 3
const O = 4

function bars(pattern, n) {
  const out = []
  for (let i = 0; i < n; i++) out.push(...pattern)
  return out
}

const TRACK_DEFS = [
  // ---------------------------------------------------------------- Sugar Crypt
  {
    id: 'crypt_shallow',
    title: 'Sugar Crypt: Shallow Halls',
    short: 'Shallow Halls',
    subtitle: 'Crisp NES dungeon crawl',
    game: 'Crypt',
    mood: 'Floors 1–4',
    bpm: 132,
    accent: '#ff6ba9',
    leadWave: 'square',
    lead: steps(`
      A4 .  C5 .  D5 .  E5 .  D5 C5 A4 .  G4 .  A4 .
      E5 .  D5 C5 D5 .  A4 .  G4 .  E4 .  G4 .  A4 .
      A4 .  C5 .  D5 .  E5 .  G5 .  E5 D5 E5 .  D5 .
      C5 .  D5 .  E5 D5 C5 A4  G4 .  A4 -  -  .  .  .
      C5 C5 .  D5 E5 .  G5 .  E5 .  D5 .  C5 .  D5 .
      E5 .  G5 .  A5 .  G5 E5  D5 .  E5 .  C5 .  D5 .
      A5 .  G5 .  E5 .  D5 .  C5 D5 E5 .  G5 .  E5 .
      E5 D5 C5 .  D5 .  C5 .  A4 -  -  -  .  .  .  .`),
    harm: steps(`
      A3 .  E4 .  A3 .  E4 .  A3 .  E4 .  A3 .  E4 .
      C4 .  G4 .  C4 .  G4 .  G3 .  D4 .  G3 .  D4 .
      A3 .  E4 .  A3 .  E4 .  E4 .  B4 .  E4 .  B4 .
      F4 .  C5 .  F4 .  C5 .  E4 .  B4 .  E4 .  G#4 .
      A3 .  E4 .  A3 .  E4 .  C4 .  G4 .  C4 .  G4 .
      C4 .  G4 .  A3 .  E4 .  G3 .  D4 .  G3 .  D4 .
      F4 .  C5 .  F4 .  C5 .  C4 .  G4 .  C4 .  G4 .
      G3 .  D4 .  E4 .  B4 .  A3 .  E4 .  A3 .  E4 .`),
    bass: steps(`
      A2 A2 .  A2 A2 .  A2 .  A2 A2 .  A2 G2 .  A2 .
      C3 C3 .  C3 C3 .  C3 .  G2 G2 .  G2 G2 .  G2 .
      A2 A2 .  A2 A2 .  A2 .  E2 E2 .  E2 E2 .  E2 .
      F2 F2 .  F2 F2 .  F2 .  E2 E2 .  E2 D2 .  E2 .
      A2 A2 .  A2 A2 .  A2 .  C3 C3 .  C3 C3 .  C3 .
      C3 C3 .  C3 A2 .  A2 .  G2 G2 .  G2 G2 .  G2 .
      F2 F2 .  F2 F2 .  F2 .  C3 C3 .  C3 C3 .  C3 .
      G2 G2 .  G2 E2 .  E2 .  A2 .  A2 .  E2 .  A2 .`),
    drum: [
      ...bars([K, 0, H, 0, S, 0, H, 0, K, 0, H, K, S, 0, H, H], 7),
      K, 0, H, 0, S, 0, H, 0, S, 0, S, S, K, 0, S, O,
    ],
  },
  {
    id: 'crypt_deep',
    title: 'Sugar Crypt: Deep Oven Descent',
    short: 'Deep Oven Descent',
    subtitle: 'Dark driving descent',
    game: 'Crypt',
    mood: 'Floors 5–9',
    bpm: 140,
    accent: '#c084fc',
    leadWave: 'square',
    lead: steps(`
      D4 .  .  D4 Eb4 .  D4 .  A4 .  .  G4 .  F4 Eb4 .
      D4 .  .  D4 Eb4 .  F4 .  G4 .  A4 .  Bb4 A4 G4 .
      D5 .  C5 .  Bb4 .  A4 .  G4 .  A4 .  Bb4 .  A4 G4
      F4 .  Eb4 .  D4 .  Eb4 .  C#4 .  .  .  A3 .  C#4 .
      D5 -  .  A4 .  Bb4 .  A4  F4 .  G4 .  A4 .  .  .
      C5 -  .  G4 .  A4 .  G4  Eb4 .  F4 .  G4 .  .  .
      Bb4 .  A4 .  G4 .  F4 .  Eb4 .  F4 .  G4 .  A4 .
      A4 .  G4 .  F4 .  E4 .  C#4 -  -  -  .  .  .  .`),
    harm: steps(`
      D3 A3 D4 A3  D3 A3 D4 A3  D3 A3 D4 A3  D3 A3 D4 A3
      D3 A3 D4 A3  D3 A3 D4 A3  D3 A3 D4 A3  D3 A3 D4 A3
      Bb2 F3 Bb3 F3  Bb2 F3 Bb3 F3  Bb2 F3 Bb3 F3  Bb2 F3 Bb3 F3
      A2 E3 A3 E3  A2 E3 A3 E3  A2 E3 C#4 E3  A2 E3 C#4 E3
      D3 A3 D4 A3  D3 A3 D4 A3  Bb2 F3 Bb3 F3  Bb2 F3 Bb3 F3
      C3 G3 C4 G3  C3 G3 C4 G3  C3 G3 C4 G3  C3 G3 C4 G3
      Bb2 F3 Bb3 F3  Bb2 F3 Bb3 F3  G2 D3 G3 D3  G2 D3 G3 D3
      A2 E3 A3 E3  A2 E3 A3 E3  A2 E3 C#4 E3  A2 C#4 E3 G4`),
    bass: steps(`
      D2 .  D2 D2 .  D2 .  D2  D2 .  D2 D2 .  D2 Eb2 .
      D2 .  D2 D2 .  D2 .  D2  D2 .  D2 D2 .  D2 F2 .
      Bb1 .  Bb1 Bb1 .  Bb1 .  Bb1  Bb1 .  Bb1 Bb1 .  Bb1 C2 .
      A1 .  A1 A1 .  A1 .  A1  A1 .  A1 A1 .  A1 Bb1 C#2
      D2 .  D2 D2 .  D2 .  D2  Bb1 .  Bb1 Bb1 .  Bb1 .  Bb1
      C2 .  C2 C2 .  C2 .  C2  C2 .  C2 C2 .  C2 .  C2
      Bb1 .  Bb1 Bb1 .  Bb1 .  Bb1  G1 .  G1 G1 .  G1 .  G1
      A1 .  A1 A1 .  A1 .  A1  A1 .  A1 A1 A1 A1 C#2 E2`),
    drum: [
      ...bars([K, 0, H, 0, S, 0, K, H, 0, K, H, 0, S, 0, H, K], 3),
      K, 0, H, 0, S, 0, K, H, S, 0, S, S, K, S, S, O,
      ...bars([K, 0, H, 0, S, 0, K, H, 0, K, H, 0, S, 0, H, K], 3),
      K, K, S, 0, S, 0, S, S, K, S, K, S, S, S, S, O,
    ],
  },
  {
    id: 'crypt_abyss',
    title: 'Sugar Crypt: Abyssal Pastry Vault',
    short: 'Abyssal Pastry Vault',
    subtitle: 'Urgent arpeggiated endless crawl',
    game: 'Crypt',
    mood: 'Floors 10+',
    bpm: 160,
    accent: '#818cf8',
    leadWave: 'square',
    lead: steps(`
      E5 .  .  .  B4 .  .  .  C5 .  .  .  B4 .  G4 .
      A4 .  .  .  B4 .  C5 .  B4 -  -  .  .  .  .  .
      E5 .  .  .  G5 .  .  .  F#5 .  .  .  E5 .  D#5 .
      E5 .  D#5 .  B4 .  .  .  D#5 -  -  .  .  .  .  .
      G5 .  F#5 .  E5 .  D#5 .  E5 .  B4 .  .  .  .  .
      C5 .  B4 .  A4 .  G4 .  A4 .  B4 .  C5 .  D5 .
      E5 .  G5 .  B5 .  A5 .  G5 .  F#5 .  E5 .  D#5 .
      B4 .  C5 .  D#5 .  F#5 .  E5 -  -  -  .  .  .  .`),
    harm: steps(`
      E4 G4 B4 E5  B4 G4 E4 G4  E4 G4 B4 E5  B4 G4 E4 G4
      A3 C4 E4 A4  E4 C4 A3 C4  B3 D#4 F#4 B4  F#4 D#4 B3 D#4
      E4 G4 B4 E5  B4 G4 E4 G4  E4 G4 B4 E5  B4 G4 E4 G4
      C4 E4 G4 C5  G4 E4 C4 E4  B3 D#4 F#4 B4  F#4 D#4 B3 F#4
      E4 G4 B4 E5  B4 G4 E4 G4  E4 G4 B4 E5  B4 G4 E4 G4
      A3 C4 E4 A4  E4 C4 A3 C4  B3 D#4 F#4 B4  F#4 D#4 B3 D#4
      C4 E4 G4 C5  G4 E4 C4 E4  B3 D#4 F#4 B4  F#4 D#4 B3 D#4
      A3 C4 E4 A4  B3 D#4 F#4 B4  E4 G4 B4 E5  B4 E5 G5 B5`),
    bass: steps(`
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      A1 A1 A1 A1 A1 A1 A1 A1  B1 B1 B1 B1 B1 B1 B1 B1
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      C2 C2 C2 C2 C2 C2 C2 C2  B1 B1 B1 B1 B1 B1 D#2 F#2
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      A1 A1 A1 A1 A1 A1 A1 A1  B1 B1 B1 B1 B1 B1 B1 B1
      C2 C2 C2 C2 C2 C2 C2 C2  B1 B1 B1 B1 B1 B1 B1 B1
      A1 A1 A1 A1 B1 B1 B1 B1  E2 E2 E2 E2 B1 B1 E2 .`),
    drum: [
      K, H, H, H, S, H, H, H, K, H, K, H, S, H, H, H,
      K, H, H, H, S, H, H, H, K, H, K, H, S, H, S, S,
      K, H, H, H, S, H, H, H, K, H, K, H, S, H, H, H,
      K, H, H, H, S, H, H, H, K, H, K, H, S, S, S, O,
      K, H, H, H, S, H, H, H, K, H, K, H, S, H, H, H,
      K, H, H, H, S, H, H, H, K, H, K, H, S, H, S, S,
      K, H, H, H, S, H, H, H, K, H, K, H, S, H, H, H,
      K, K, S, S, K, K, S, S, S, S, S, S, K, S, K, O,
    ],
  },
  {
    id: 'boss_rush',
    title: "Boss Rush: Confectioner's Wrath",
    short: "Confectioner's Wrath",
    subtitle: 'Dramatic boss battle',
    game: 'Crypt',
    mood: 'Boss floor',
    bpm: 150,
    accent: '#ffd24d',
    leadWave: 'square',
    lead: steps(`
      A4 A4 .  A4 C5 .  A4 .  E5 .  D5 .  C5 .  B4 .
      A4 A4 .  A4 C5 .  A4 .  G4 .  A4 .  B4 .  G#4 .
      A4 A4 .  A4 C5 .  A4 .  E5 .  D5 .  C5 .  B4 .
      C5 .  B4 .  A4 .  G#4 .  E4 -  -  .  .  .  .  .
      E5 -  .  E5 F5 .  E5 .  D5 .  C5 .  B4 .  C5 .
      D5 -  .  D5 E5 .  D5 .  C5 .  B4 .  A4 .  G#4 .
      A4 .  C5 .  E5 .  A5 .  G5 .  E5 .  D5 .  C5 .
      B4 .  C5 .  D5 .  B4 .  G#4 -  -  .  E4 .  G#4 B4`),
    harm: steps(`
      A3 E4 A4 E4  A3 E4 A4 E4  A3 E4 A4 E4  A3 E4 A4 E4
      F3 C4 F4 C4  F3 C4 F4 C4  E3 B3 E4 B3  E3 B3 E4 G#4
      A3 E4 A4 E4  A3 E4 A4 E4  A3 E4 A4 E4  A3 E4 A4 E4
      F3 C4 F4 C4  E3 B3 E4 B3  E3 G#3 B3 E4  G#3 B3 E4 G#4
      C4 G4 C5 G4  C4 G4 C5 G4  G3 D4 G4 D4  G3 D4 G4 D4
      D4 A4 D5 A4  D4 A4 D5 A4  E3 B3 E4 B3  E3 B3 E4 G#4
      A3 E4 A4 E4  A3 E4 A4 E4  C4 G4 C5 G4  C4 G4 C5 G4
      G3 D4 G4 D4  G3 D4 G4 D4  E3 G#3 B3 E4  G#3 B3 E4 B4`),
    bass: steps(`
      A2 A2 A2 A2 A2 A2 A2 A2  A2 A2 A2 A2 A2 A2 G2 A2
      F2 F2 F2 F2 F2 F2 F2 F2  E2 E2 E2 E2 E2 E2 D2 E2
      A2 A2 A2 A2 A2 A2 A2 A2  A2 A2 A2 A2 A2 A2 G2 A2
      F2 F2 F2 F2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      C3 C3 C3 C3 C3 C3 C3 C3  G2 G2 G2 G2 G2 G2 G2 G2
      D3 D3 D3 D3 D3 D3 D3 D3  E2 E2 E2 E2 E2 E2 E2 E2
      A2 A2 A2 A2 A2 A2 A2 A2  C3 C3 C3 C3 C3 C3 C3 C3
      G2 G2 G2 G2 G2 G2 G2 G2  E2 E2 E2 E2 E2 E2 G#2 B2`),
    drum: [
      ...bars([K, 0, S, 0, K, K, S, 0, K, 0, S, 0, K, K, S, S], 3),
      K, 0, S, 0, K, K, S, 0, S, S, K, S, S, S, S, O,
      ...bars([K, 0, S, 0, K, K, S, 0, K, 0, S, 0, K, K, S, S], 3),
      K, K, S, K, K, S, K, S, S, S, S, S, K, S, S, O,
    ],
  },
  {
    id: 'burnt_batch',
    title: 'Burnt Batch: Scorched Permadeath',
    short: 'Scorched Permadeath',
    subtitle: 'Thrash 8-bit hardcore',
    game: 'Crypt',
    mood: 'Burnt Batch permadeath',
    bpm: 176,
    accent: '#f43f5e',
    leadWave: 'sawtooth',
    lead: steps(`
      E4 E4 F4 E4  E4 E4 Bb4 A4  E4 E4 F4 E4  G4 F4 E4 D4
      E4 E4 F4 E4  E4 E4 Bb4 A4  C5 .  Bb4 .  A4 .  G4 F4
      E4 E4 F4 E4  E4 E4 Bb4 A4  E4 E4 F4 E4  G4 F4 E4 D4
      F4 .  E4 .  D4 .  C4 .  B3 -  -  .  E4 F4 E4 D4
      E5 .  D5 .  C5 .  Bb4 .  A4 .  Bb4 .  C5 .  D5 .
      C5 .  Bb4 .  A4 .  G4 .  F4 .  G4 .  A4 .  B4 .
      E5 E5 .  E5  D5 .  C5 .  Bb4 .  A4 .  G4 .  F4 .
      E4 F4 E4 Bb4  A4 G4 F4 E4  E4 -  -  -  .  .  E4 F4`),
    harm: steps(`
      E3 .  E3 .  E3 .  E3 .  E3 .  E3 .  E3 .  E3 .
      E3 .  E3 .  E3 .  E3 .  E3 .  E3 .  E3 .  E3 .
      E3 .  E3 .  E3 .  E3 .  E3 .  E3 .  E3 .  E3 .
      F3 .  F3 .  D3 .  D3 .  B2 .  B2 .  B2 .  D#3 .
      E4 G4 E4 G4  E4 G4 E4 G4  E4 G4 E4 G4  E4 G4 E4 G4
      C4 Eb4 C4 Eb4  C4 Eb4 C4 Eb4  C4 Eb4 C4 Eb4  B3 D#4 B3 D#4
      E4 G4 E4 G4  E4 G4 E4 G4  E4 G4 E4 G4  E4 G4 E4 G4
      F4 A4 F4 A4  B3 D#4 F#4 B3  E4 G4 B4 E4  B3 G3 E3 .`),
    bass: steps(`
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 F2 E2
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      F2 F2 F2 F2 F2 F2 F2 F2  D2 D2 D2 D2 B1 B1 B1 D#2
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      C2 C2 C2 C2 C2 C2 C2 C2  C2 C2 C2 C2 B1 B1 B1 B1
      E2 E2 E2 E2 E2 E2 E2 E2  E2 E2 E2 E2 E2 E2 E2 E2
      F2 F2 F2 F2 F2 F2 F2 F2  B1 B1 B1 B1 B1 B1 E2 E2`),
    drum: [
      ...bars([K, K, S, K, K, K, S, K, K, K, S, K, K, K, S, S], 7),
      K, K, S, K, S, S, K, S, S, S, S, S, K, S, K, O,
    ],
  },

  // ----------------------------------------------------------------- Crumb Zero
  {
    id: 'mud_dawn',
    title: 'Crumb Zero: Dawn Over Crumbs',
    short: 'Dawn Over Crumbs',
    subtitle: 'Melancholic daytime synthwave',
    game: 'MUD',
    mood: 'Daytime exploration',
    bpm: 92,
    accent: '#4ade80',
    leadWave: 'square',
    lead: steps(`
      E5 -  -  -  D5 -  C5 -  B4 -  -  -  .  .  .  .
      C5 -  -  -  B4 -  A4 -  G4 -  -  -  .  .  A4 B4
      C5 -  -  -  E5 -  D5 -  C5 -  B4 -  A4 -  -  .
      B4 -  -  -  .  .  G#4 -  B4 -  -  -  .  .  .  .
      E5 -  G5 -  A5 -  G5 -  E5 -  D5 -  C5 -  -  .
      D5 -  E5 -  D5 -  B4 -  A4 -  -  -  .  .  .  .
      C5 -  B4 -  A4 -  G4 -  A4 -  B4 -  C5 -  D5 .
      B4 -  -  -  .  .  .  .  E4 -  -  -  .  .  .  .`),
    harm: steps(`
      A3 C4 E4 C4  A3 C4 E4 C4  E3 G#3 B3 G#3  E3 G#3 B3 G#3
      F3 A3 C4 A3  F3 A3 C4 A3  C4 E4 G4 E4  C4 E4 G4 E4
      A3 C4 E4 C4  A3 C4 E4 C4  F3 A3 C4 A3  F3 A3 C4 A3
      E3 G#3 B3 G#3  E3 G#3 B3 G#3  E3 G#3 B3 D4  E3 G#3 B3 D4
      C4 E4 G4 E4  C4 E4 G4 E4  G3 B3 D4 B3  G3 B3 D4 B3
      F3 A3 C4 A3  F3 A3 C4 A3  A3 C4 E4 C4  A3 C4 E4 C4
      F3 A3 C4 A3  F3 A3 C4 A3  G3 B3 D4 B3  G3 B3 D4 B3
      E3 G#3 B3 G#3  E3 G#3 B3 G#3  A3 C4 E4 C4  A3 C4 E4 .`),
    bass: steps(`
      A2 -  -  -  -  -  A2 -  E2 -  -  -  -  -  E2 -
      F2 -  -  -  -  -  F2 -  C2 -  -  -  -  -  C2 -
      A2 -  -  -  -  -  A2 -  F2 -  -  -  -  -  F2 -
      E2 -  -  -  -  -  E2 -  E2 -  -  -  G#2 -  B2 -
      C3 -  -  -  -  -  C3 -  G2 -  -  -  -  -  G2 -
      F2 -  -  -  -  -  F2 -  A2 -  -  -  -  -  A2 -
      F2 -  -  -  -  -  F2 -  G2 -  -  -  -  -  G2 -
      E2 -  -  -  -  -  E2 -  A2 -  -  -  -  -  .  .`),
    drum: bars([K, 0, 0, 0, S, 0, 0, 0, 0, 0, K, 0, S, 0, 0, H], 8),
  },
  {
    id: 'mud_night',
    title: 'Crumb Zero: Sugar Fog Nightfall',
    short: 'Sugar Fog Nightfall',
    subtitle: 'Eerie nocturnal tension',
    game: 'MUD',
    mood: 'Nightfall',
    bpm: 76,
    accent: '#a78bfa',
    leadWave: 'triangle',
    lead: steps(`
      A5 -  -  -  -  -  -  .  .  .  .  .  Eb5 -  -  .
      .  .  .  .  D5 -  -  -  .  .  .  .  .  .  .  .
      Bb5 -  -  -  -  -  .  .  A5 -  -  -  .  .  .  .
      .  .  F#5 -  -  -  -  -  .  .  .  .  .  .  .  .
      A5 -  -  .  .  .  Bb5 -  -  .  .  .  A5 -  -  .
      G5 -  -  -  .  .  .  .  Eb5 -  -  -  .  .  .  .
      F5 -  -  -  .  .  Eb5 -  -  .  D5 -  -  -  .  .
      C#5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .`),
    harm: steps(`
      D4 .  .  .  .  .  .  .  A4 .  .  .  .  .  .  .
      Bb3 .  .  .  .  .  .  .  F4 .  .  .  .  .  .  .
      G3 .  .  .  .  .  .  .  D4 .  .  .  .  .  .  .
      A3 .  .  .  .  .  .  .  C#4 .  .  .  .  .  .  .
      D4 .  .  .  .  .  .  .  A4 .  .  .  .  .  .  .
      Eb4 .  .  .  .  .  .  .  Bb4 .  .  .  .  .  .  .
      Bb3 .  .  .  .  .  .  .  F4 .  .  .  .  .  .  .
      A3 .  .  .  .  .  .  .  C#4 .  .  .  E4 .  .  .`),
    bass: steps(`
      D2 .  .  .  .  .  D2 .  .  .  D2 .  .  .  .  .
      Bb1 .  .  .  .  .  Bb1 .  .  .  Bb1 .  .  .  .  .
      G1 .  .  .  .  .  G1 .  .  .  G1 .  .  .  .  .
      A1 .  .  .  .  .  A1 .  .  .  A1 .  .  .  C#2 .
      D2 .  .  .  .  .  D2 .  .  .  D2 .  .  .  .  .
      Eb2 .  .  .  .  .  Eb2 .  .  .  Eb2 .  .  .  .  .
      Bb1 .  .  .  .  .  Bb1 .  .  .  Bb1 .  .  .  .  .
      A1 .  .  .  .  .  A1 .  .  .  A1 .  .  .  .  .`),
    drum: [...bars([K, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0], 7), K, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 3, 0],
  },
  {
    id: 'mud_siege',
    title: 'Crumb Zero: Horde at the Barricade',
    short: 'Horde at the Barricade',
    subtitle: 'Urgent siege combat',
    game: 'MUD',
    mood: 'Siege / combat',
    bpm: 156,
    accent: '#fb923c',
    leadWave: 'square',
    lead: steps(`
      G4 G4 .  G4 Bb4 .  G4 .  C5 .  Bb4 .  G4 .  F4 .
      G4 G4 .  G4 Bb4 .  G4 .  D5 .  C5 .  Bb4 .  A4 .
      Eb5 .  D5 .  C5 .  Bb4 .  C5 .  Bb4 .  A4 .  G4 .
      F#4 .  .  .  A4 .  C5 .  D5 -  -  .  .  .  .  .
      G5 .  .  G5  F5 .  Eb5 .  D5 .  Eb5 .  D5 .  Bb4 .
      C5 .  .  C5  Bb4 .  A4 .  G4 .  A4 .  Bb4 .  C5 .
      D5 .  Eb5 .  D5 .  C5 .  Bb4 .  A4 .  G4 .  F#4 .
      G4 -  -  -  .  .  D4 .  G4 -  -  .  .  .  F#4 .`),
    harm: steps(`
      G3 D4 G3 D4  G3 D4 G3 D4  G3 D4 G3 D4  G3 D4 G3 D4
      Eb3 Bb3 Eb3 Bb3  Eb3 Bb3 Eb3 Bb3  Eb3 Bb3 Eb3 Bb3  Eb3 Bb3 Eb3 Bb3
      C3 G3 C3 G3  C3 G3 C3 G3  D3 A3 D3 A3  D3 A3 D3 A3
      D3 A3 D3 A3  D3 F#3 A3 D4  D3 F#3 A3 D4  D3 F#3 A3 C5
      G3 Bb3 D4 G4  G3 Bb3 D4 G4  G3 Bb3 D4 G4  G3 Bb3 D4 G4
      C4 Eb4 G4 C4  C4 Eb4 G4 C4  C4 Eb4 G4 C4  C4 Eb4 G4 C4
      Eb3 G3 Bb3 Eb4  Eb3 G3 Bb3 Eb4  D3 F#3 A3 D4  D3 F#3 A3 D4
      G3 Bb3 D4 G4  G3 Bb3 D4 G4  G3 Bb3 D4 G4  D4 G4 Bb4 .`),
    bass: steps(`
      G2 G2 G2 G2 G2 G2 G2 G2  G2 G2 G2 G2 G2 G2 G2 G2
      Eb2 Eb2 Eb2 Eb2 Eb2 Eb2 Eb2 Eb2  Eb2 Eb2 Eb2 Eb2 Eb2 Eb2 Eb2 Eb2
      C2 C2 C2 C2 C2 C2 C2 C2  D2 D2 D2 D2 D2 D2 D2 D2
      D2 D2 D2 D2 D2 D2 D2 D2  D2 D2 D2 D2 D2 D2 F#2 A2
      G2 G2 G2 G2 G2 G2 G2 G2  G2 G2 G2 G2 G2 G2 G2 G2
      C2 C2 C2 C2 C2 C2 C2 C2  C2 C2 C2 C2 C2 C2 C2 C2
      Eb2 Eb2 Eb2 Eb2 Eb2 Eb2 Eb2 Eb2  D2 D2 D2 D2 D2 D2 D2 D2
      G2 G2 G2 G2 G2 G2 G2 G2  G2 G2 G2 G2 D2 D2 G2 .`),
    drum: [
      ...bars([K, 0, K, S, 0, K, S, 0, K, 0, K, S, 0, K, S, S], 3),
      K, 0, K, S, 0, K, S, 0, S, S, K, S, S, S, S, O,
      ...bars([K, 0, K, S, 0, K, S, 0, K, 0, K, S, 0, K, S, S], 3),
      K, K, S, K, K, S, S, S, K, S, K, S, S, S, K, O,
    ],
  },
  {
    id: 'mud_safehouse',
    title: 'Crumb Zero: Safehouse Hearth',
    short: 'Safehouse Hearth',
    subtitle: 'Warm lo-fi 8-bit respite',
    game: 'MUD',
    mood: 'Claimed safehouse',
    bpm: 80,
    accent: '#fbbf24',
    leadWave: 'triangle',
    lead: steps(`
      E5 -  -  G5 -  -  A5 -  G5 -  E5 -  D5 -  -  .
      C5 -  -  D5 -  -  E5 -  -  -  .  .  G4 -  A4 .
      C5 -  -  E5 -  -  G5 -  E5 -  D5 -  C5 -  -  .
      D5 -  -  C5 -  -  A4 -  -  -  .  .  .  .  .  .
      A4 -  C5 -  E5 -  -  .  G5 -  E5 -  D5 -  C5 .
      D5 -  -  E5 -  -  C5 -  -  -  .  .  A4 -  C5 .
      D5 -  E5 -  G5 -  -  .  E5 -  D5 -  C5 -  A4 .
      G4 -  -  A4 -  -  C5 -  -  -  -  .  .  .  .  .`),
    harm: steps(`
      C4 .  E4 .  G4 .  E4 .  C4 .  E4 .  G4 .  E4 .
      A3 .  C4 .  E4 .  C4 .  A3 .  C4 .  E4 .  C4 .
      F3 .  A3 .  C4 .  A3 .  F3 .  A3 .  C4 .  A3 .
      G3 .  B3 .  D4 .  B3 .  G3 .  B3 .  D4 .  B3 .
      A3 .  C4 .  E4 .  C4 .  A3 .  C4 .  E4 .  C4 .
      F3 .  A3 .  C4 .  A3 .  F3 .  A3 .  C4 .  A3 .
      G3 .  B3 .  D4 .  B3 .  G3 .  B3 .  D4 .  B3 .
      C4 .  E4 .  G4 .  E4 .  C4 .  E4 .  G4 .  .  .`),
    bass: steps(`
      C3 -  -  -  -  -  G2 -  C3 -  -  -  -  -  .  .
      A2 -  -  -  -  -  E2 -  A2 -  -  -  -  -  .  .
      F2 -  -  -  -  -  C3 -  F2 -  -  -  -  -  .  .
      G2 -  -  -  -  -  D3 -  G2 -  -  -  -  -  .  .
      A2 -  -  -  -  -  E2 -  A2 -  -  -  -  -  .  .
      F2 -  -  -  -  -  C3 -  F2 -  -  -  -  -  .  .
      G2 -  -  -  -  -  D3 -  G2 -  -  -  -  -  .  .
      C3 -  -  -  -  -  G2 -  C3 -  -  -  -  -  .  .`),
    drum: bars([K, 0, 0, 0, 0, 0, 3, 0, 0, 0, S, 0, 0, 0, 3, 0], 8),
  },

  // -------------------------------------------------------------- Arcade shared
  {
    id: 'bakery_chill',
    title: 'Bakery Chill: Arcade Lobby',
    short: 'Arcade Lobby',
    subtitle: 'Cozy upbeat chiptune groove',
    game: 'Arcade',
    mood: 'Lobby / hub',
    bpm: 104,
    accent: '#38bdf8',
    leadWave: 'square',
    lead: steps(`
      E5 .  G5 .  A5 .  G5 .  E5 .  D5 .  C5 .  D5 .
      E5 .  .  .  G4 .  A4 .  C5 .  .  .  .  .  .  .
      D5 .  E5 .  G5 .  E5 .  D5 .  C5 .  A4 .  C5 .
      D5 .  .  .  .  .  B4 .  D5 .  .  .  .  .  E5 .
      E5 .  G5 .  A5 .  G5 .  E5 .  D5 .  C5 .  D5 .
      E5 .  G5 .  C6 .  .  .  A5 .  G5 .  E5 .  D5 .
      C5 .  D5 .  E5 .  G5 .  A5 .  G5 .  E5 .  D5 .
      C5 -  -  -  .  .  G4 .  C5 -  -  .  .  .  .  .`),
    harm: steps(`
      C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4
      A3 C4 E4 C4  A3 C4 E4 C4  A3 C4 E4 C4  A3 C4 E4 C4
      F3 A3 C4 A3  F3 A3 C4 A3  F3 A3 C4 A3  F3 A3 C4 A3
      G3 B3 D4 B3  G3 B3 D4 B3  G3 B3 D4 B3  G3 B3 D4 B3
      C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4
      A3 C4 E4 C4  A3 C4 E4 C4  A3 C4 E4 C4  A3 C4 E4 C4
      F3 A3 C4 A3  F3 A3 C4 A3  G3 B3 D4 B3  G3 B3 D4 B3
      C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 .`),
    bass: steps(`
      C3 .  .  C3 .  .  G2 .  C3 .  .  C3 .  .  G2 .
      A2 .  .  A2 .  .  E2 .  A2 .  .  A2 .  .  E2 .
      F2 .  .  F2 .  .  C3 .  F2 .  .  F2 .  .  C3 .
      G2 .  .  G2 .  .  D3 .  G2 .  .  G2 .  .  D3 .
      C3 .  .  C3 .  .  G2 .  C3 .  .  C3 .  .  G2 .
      A2 .  .  A2 .  .  E2 .  A2 .  .  A2 .  .  G2 .
      F2 .  .  F2 .  .  C3 .  G2 .  .  G2 .  .  D3 .
      C3 .  .  C3 .  .  G2 .  C3 .  .  .  G2 .  C3 .`),
    drum: bars([K, 0, H, 0, S, 0, H, 0, K, 0, K, H, S, 0, H, H], 8),
  },
  {
    id: 'sweet_victory',
    title: 'Sweet Victory Fanfare',
    short: 'Sweet Victory',
    subtitle: 'Triumphant victory theme',
    game: 'Arcade',
    mood: 'Victory',
    bpm: 138,
    accent: '#fde047',
    leadWave: 'square',
    lead: steps(`
      C5 .  C5 .  C5 .  E5 -  G5 -  -  -  .  .  .  .
      A5 .  G5 .  A5 .  C6 -  G5 -  -  -  .  .  .  .
      F5 .  F5 .  F5 .  A5 -  G5 .  F5 .  E5 .  D5 .
      E5 .  D5 .  C5 .  D5 .  E5 -  -  -  .  .  G5 .
      C6 -  -  G5  A5 -  -  E5  F5 -  -  D5  E5 -  -  C5
      D5 .  E5 .  F5 .  G5 .  A5 -  -  .  G5 .  .  .
      C6 .  B5 .  A5 .  G5 .  A5 .  G5 .  F5 .  E5 .
      D5 .  E5 .  F5 .  D5 .  C5 -  -  -  -  .  .  .`),
    harm: steps(`
      C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4  C4 E4 G4 E4
      F3 A3 C4 A3  F3 A3 C4 A3  C4 E4 G4 E4  C4 E4 G4 E4
      F3 A3 C4 A3  F3 A3 C4 A3  G3 B3 D4 B3  G3 B3 D4 B3
      C4 E4 G4 E4  G3 B3 D4 B3  C4 E4 G4 E4  C4 E4 G4 E4
      C4 E4 G4 E4  A3 C4 E4 A3  F3 A3 C4 A3  C4 E4 G4 E4
      G3 B3 D4 B3  G3 B3 D4 B3  F3 A3 C4 A3  G3 B3 D4 B3
      A3 C4 E4 A3  A3 C4 E4 A3  F3 A3 C4 A3  G3 B3 D4 B3
      G3 B3 D4 B3  G3 B3 D4 B3  C4 E4 G4 E4  C4 E4 G4 C5`),
    bass: steps(`
      C3 .  C3 .  C3 .  C3 .  C3 .  C3 .  G2 .  G2 .
      F2 .  F2 .  F2 .  F2 .  C3 .  C3 .  C3 .  G2 .
      F2 .  F2 .  F2 .  F2 .  G2 .  G2 .  G2 .  G2 .
      C3 .  C3 .  G2 .  G2 .  C3 .  C3 .  C3 .  G2 .
      C3 .  C3 .  A2 .  A2 .  F2 .  F2 .  C3 .  C3 .
      G2 .  G2 .  G2 .  G2 .  F2 .  F2 .  G2 .  G2 .
      A2 .  A2 .  A2 .  A2 .  F2 .  F2 .  G2 .  G2 .
      G2 .  G2 .  G2 .  G2 .  C3 .  C3 .  G2 .  C3 .`),
    drum: [
      ...bars([K, 0, H, 0, S, 0, H, 0, K, 0, H, K, S, 0, H, 0], 7),
      K, 0, S, 0, K, 0, S, S, K, 0, S, 0, K, S, K, O,
    ],
  },
  {
    id: 'cold_oven',
    title: 'Cold Oven: Game Over',
    short: 'Cold Oven',
    subtitle: 'Nostalgic defeat epitaph',
    game: 'Arcade',
    mood: 'Game over',
    bpm: 66,
    accent: '#94a3b8',
    leadWave: 'triangle',
    lead: steps(`
      E5 -  -  -  D5 -  -  -  C5 -  -  -  B4 -  -  -
      A4 -  -  -  -  -  -  -  .  .  C5 -  B4 -  A4 -
      G4 -  -  -  A4 -  -  -  B4 -  -  -  E4 -  -  -
      A4 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .
      C5 -  -  -  B4 -  -  -  A4 -  -  -  G4 -  -  -
      F4 -  -  -  E4 -  -  -  D4 -  -  -  -  -  -  -
      E4 -  -  -  G4 -  -  -  B4 -  -  -  D5 -  -  -
      C5 -  -  -  -  -  -  -  A4 -  -  -  -  -  -  .`),
    harm: steps(`
      A3 .  .  .  C4 .  .  .  E4 .  .  .  C4 .  .  .
      A3 .  .  .  C4 .  .  .  E4 .  .  .  C4 .  .  .
      E3 .  .  .  G3 .  .  .  B3 .  .  .  G3 .  .  .
      A3 .  .  .  C4 .  .  .  E4 .  .  .  C4 .  .  .
      A3 .  .  .  C4 .  .  .  E4 .  .  .  C4 .  .  .
      D4 .  .  .  F4 .  .  .  A4 .  .  .  F4 .  .  .
      E3 .  .  .  G#3 .  .  .  B3 .  .  .  G#3 .  .  .
      A3 .  .  .  C4 .  .  .  E4 .  .  .  .  .  .  .`),
    bass: steps(`
      A2 -  -  -  -  -  -  -  E2 -  -  -  -  -  -  -
      A2 -  -  -  -  -  -  -  E2 -  -  -  -  -  -  -
      E2 -  -  -  -  -  -  -  B1 -  -  -  -  -  -  -
      A2 -  -  -  -  -  -  -  E2 -  -  -  -  -  -  -
      A2 -  -  -  -  -  -  -  E2 -  -  -  -  -  -  -
      D2 -  -  -  -  -  -  -  A2 -  -  -  -  -  -  -
      E2 -  -  -  -  -  -  -  E2 -  -  -  G#2 -  -  -
      A2 -  -  -  -  -  -  -  A1 -  -  -  -  -  -  .`),
    drum: bars([K, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 8),
  },
]

export const JUKEBOX_TRACKS = TRACK_DEFS.map((t) => ({
  id: t.id,
  title: t.title,
  short: t.short,
  subtitle: t.subtitle,
  game: t.game,
  mood: t.mood,
  bpm: t.bpm,
  accent: t.accent,
}))

export const TRACK_GROUPS = ['Crypt', 'MUD', 'Arcade'].map((game) => ({
  game,
  tracks: JUKEBOX_TRACKS.filter((t) => t.game === game),
}))

const TRACKS = Object.fromEntries(TRACK_DEFS.map((t) => [t.id, t]))

// Legacy IDs used by older callers / the Go backend (music_track: dungeon|boss|mud|lobby).
const TRACK_ALIASES = {
  lobby: 'bakery_chill',
  bakery: 'bakery_chill',
  dungeon: 'crypt_shallow',
  sugar_crypt: 'crypt_shallow',
  crypt: 'crypt_shallow',
  mud: 'mud_dawn',
  crumb_zero: 'mud_dawn',
  boss: 'boss_rush',
  victory: 'sweet_victory',
  game_over: 'cold_oven',
  gameover: 'cold_oven',
}

export function resolveTrackId(name) {
  if (!name) return 'bakery_chill'
  const key = String(name).toLowerCase()
  if (TRACKS[key]) return key
  return TRACK_ALIASES[key] || 'bakery_chill'
}

// Context -> track mapping for Sugar Crypt, Crumb Zero and the arcade lobby.
const CONTEXT_TRACKS = {
  crypt: {
    gameover: 'cold_oven',
    defeat: 'cold_oven',
    victory: 'sweet_victory',
    burnt_batch: 'burnt_batch',
    hardcore: 'burnt_batch',
    boss: 'boss_rush',
    abyss: 'crypt_abyss',
    deep: 'crypt_deep',
    shallow: 'crypt_shallow',
    explore: 'crypt_shallow',
  },
  mud: {
    victory: 'sweet_victory',
    gameover: 'cold_oven',
    defeat: 'cold_oven',
    siege: 'mud_siege',
    combat: 'mud_siege',
    safehouse: 'mud_safehouse',
    night: 'mud_night',
    explore: 'mud_dawn',
    day: 'mud_dawn',
    dawn: 'mud_dawn',
  },
  lobby: {
    lobby: 'bakery_chill',
    hub: 'bakery_chill',
  },
}

const GAME_ALIASES = {
  crypt: 'crypt',
  sugar_crypt: 'crypt',
  'sugar-crypt': 'crypt',
  dungeon: 'crypt',
  'dungeon-crawler': 'crypt',
  mud: 'mud',
  crumb_zero: 'mud',
  'crumb-zero': 'mud',
  'hidden-mud': 'mud',
  lobby: 'lobby',
  arcade: 'lobby',
  hub: 'lobby',
}

export function trackForContext(game, context) {
  const g = GAME_ALIASES[String(game || '').toLowerCase()] || (game ? null : 'lobby')
  const c = String(context || '').toLowerCase()
  if (g === 'lobby' || c === 'lobby') return 'bakery_chill'
  if (g && CONTEXT_TRACKS[g] && CONTEXT_TRACKS[g][c]) return CONTEXT_TRACKS[g][c]
  for (const table of Object.values(CONTEXT_TRACKS)) {
    if (table[c]) return table[c]
  }
  if (TRACKS[c]) return c
  return null
}

const CROSSFADE_S = 0.15
const LOOKAHEAD_S = 0.12
const SCHEDULER_MS = 25

class ChiptuneEngine {
  constructor() {
    this.ctx = null
    this.master = null
    this.musicBus = null
    this.muted = false
    this.sfxMuted = false
    this.volume = 0.25
    this.currentTrack = 'bakery_chill'
    this.playing = false
    this.paused = false
    this.stepIdx = 0
    this.nextStepTime = 0
    this.scheduler = null
    this.noiseBuffer = null
    this.gestureUnlocked = false
    this.pendingStart = null
    this.fadeToken = 0
    this.fadingOut = false
    this.manualLock = false
    this.context = { game: 'lobby', context: 'lobby' }
    this.contextTrack = 'bakery_chill'
    this.eqLevels = [18, 24, 30, 22, 36, 28, 20, 32, 24, 18, 26, 16]
    this.listeners = new Set()
    this.installGestureUnlock()
    this.installContextBridge()
  }

  // ---------------------------------------------------------------- plumbing
  subscribe(fn) {
    this.listeners.add(fn)
    fn(this.getState())
    return () => this.listeners.delete(fn)
  }

  notify() {
    const st = this.getState()
    for (const fn of this.listeners) {
      try { fn(st) } catch { /* ignore listener errors */ }
    }
  }

  getTracks() {
    return JUKEBOX_TRACKS
  }

  getState() {
    const meta = JUKEBOX_TRACKS.find((t) => t.id === this.currentTrack) || JUKEBOX_TRACKS[0]
    const ctxMeta = JUKEBOX_TRACKS.find((t) => t.id === this.contextTrack) || null
    return {
      playing: this.playing,
      paused: this.paused,
      muted: this.muted,
      sfxMuted: this.sfxMuted,
      volume: this.volume,
      trackId: this.currentTrack,
      track: meta,
      stepIdx: this.stepIdx,
      eqLevels: [...this.eqLevels],
      manualLock: this.manualLock,
      autoContext: !this.manualLock,
      contextGame: this.context.game,
      contextName: this.context.context,
      contextTrack: this.contextTrack,
      contextTrackTitle: ctxMeta ? ctxMeta.title : '',
      unlocked: this.gestureUnlocked,
    }
  }

  installGestureUnlock() {
    const win = globalThis.window
    if (!win || typeof win.addEventListener !== 'function') return
    const unlock = () => {
      if (this.gestureUnlocked) return
      this.gestureUnlocked = true
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
      this.startPending()
    }
    for (const ev of ['pointerdown', 'keydown', 'touchstart', 'touchend', 'click']) {
      win.addEventListener(ev, unlock, { capture: true, passive: true })
    }
    const doc = globalThis.document
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', () => {
        if (doc.hidden) {
          this._resumeAfterHidden = this.playing && !this.paused && !this.muted
          if (this._resumeAfterHidden) this.pause()
          if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {})
        } else {
          if (this.ctx && this.ctx.state === 'suspended' && this.gestureUnlocked) {
            this.ctx.resume().catch(() => {})
          }
          if (this._resumeAfterHidden) {
            this._resumeAfterHidden = false
            this.resume()
          }
        }
      })
    }
  }

  startPending() {
    const pending = this.pendingStart
    if (!pending || this.playing || this.paused || this.muted || !this.gestureUnlocked) return
    this.pendingStart = null
    this.beginTrack(pending, true)
  }

  installContextBridge() {
    const win = globalThis.window
    if (!win || typeof win.addEventListener !== 'function') return
    win.addEventListener('llmcake:music-context', (ev) => {
      const detail = (ev && ev.detail) || {}
      this.setMusicContext(detail.game, detail.context)
    })
  }

  ensureContext() {
    if (typeof globalThis.window === 'undefined') return false
    const AudioCtx = globalThis.window.AudioContext || globalThis.window.webkitAudioContext
    if (!AudioCtx) return false
    if (!this.ctx) {
      this.ctx = new AudioCtx()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : this.volume
      this.master.connect(this.ctx.destination)
      this.musicBus = this.ctx.createGain()
      this.musicBus.gain.value = 1
      this.musicBus.connect(this.master)
      this.noiseBuffer = this.createNoiseBuffer()
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return true
  }

  createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate
    const length = Math.floor(sampleRate * 0.25)
    const buffer = this.ctx.createBuffer(1, length, sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    return buffer
  }

  setSFXMuted(muted) {
    this.sfxMuted = Boolean(muted)
    this.notify()
  }

  toggleSFXMute() {
    this.setSFXMuted(!this.sfxMuted)
  }

  setMuted(muted) {
    this.muted = Boolean(muted)
    if (!this.muted) this.startPending()
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02)
    }
    this.notify()
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0))
    if (this.master && this.ctx && !this.muted) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02)
    }
    this.notify()
  }

  // ------------------------------------------------------------- SFX voices
  playTone(freq, type, duration, gainVal, startOffset = 0, slideTo = null) {
    if (this.muted || !this.gestureUnlocked || !this.ensureContext()) return
    const now = this.ctx.currentTime + startOffset
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration)
    }
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(this.master)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  playNoise(duration, gainVal, highpass = 1200) {
    if (this.muted || !this.gestureUnlocked || !this.ensureContext() || !this.noiseBuffer) return
    this.noiseHit(this.ctx.currentTime, duration, gainVal, 'highpass', highpass, this.master)
  }

  noiseHit(when, duration, gainVal, filterType, freq, dest) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.setValueAtTime(freq, when)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(gainVal, when)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    src.start(when)
    src.stop(when + duration + 0.02)
  }

  // ----------------------------------------------------------- music voices
  musicVoice(freq, type, when, duration, gainVal, detune = 0) {
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, when)
    if (detune) osc.detune.setValueAtTime(detune, when)
    const attack = 0.006
    const release = Math.min(0.05, duration * 0.3)
    const sustainEnd = Math.max(when + attack + 0.005, when + duration - release)
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.linearRampToValueAtTime(gainVal, when + attack)
    gain.gain.setValueAtTime(gainVal * 0.8, sustainEnd)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration + release)
    osc.connect(gain)
    gain.connect(this.musicBus)
    osc.start(when)
    osc.stop(when + duration + release + 0.02)
  }

  musicKick(when) {
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(150, when)
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.09)
    gain.gain.setValueAtTime(0.26, when)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.11)
    osc.connect(gain)
    gain.connect(this.musicBus)
    osc.start(when)
    osc.stop(when + 0.13)
  }

  musicDrum(code, when) {
    if (!this.noiseBuffer) return
    const kick = code === 1 || code === 5
    const snare = code === 2 || code === 6
    const hat = code === 3 || code === 5 || code === 6
    if (kick) this.musicKick(when)
    if (snare) {
      this.noiseHit(when, 0.09, 0.13, 'bandpass', 1900, this.musicBus)
      this.musicVoice(190, 'triangle', when, 0.05, 0.08)
    }
    if (hat) this.noiseHit(when, 0.03, 0.05, 'highpass', 6500, this.musicBus)
    if (code === 4) this.noiseHit(when, 0.14, 0.05, 'highpass', 5200, this.musicBus)
  }

  // Length in steps of the note starting at idx (ties extend it).
  noteLength(channel, idx) {
    let len = 1
    while (len < 16 && channel[(idx + len) % channel.length] === '-') len++
    return len
  }

  scheduleStep(track, idx, when, stepDur) {
    const li = idx % track.lead.length
    const hi = idx % track.harm.length
    const bi = idx % track.bass.length
    const leadN = track.lead[li]
    const harmN = track.harm[hi]
    const bassN = track.bass[bi]
    const drumN = track.drum[idx % track.drum.length] || 0
    const sounding = (n) => Boolean(n) && n !== '.' && n !== '-'

    if (sounding(leadN)) {
      const f = noteFreq(leadN)
      const dur = stepDur * this.noteLength(track.lead, li) * 0.92
      const wave = track.leadWave || 'square'
      if (f) {
        this.musicVoice(f, wave, when, dur, wave === 'square' ? 0.1 : 0.16)
        if (wave === 'square') this.musicVoice(f, 'square', when, dur, 0.03, 8)
      }
    }
    if (sounding(harmN)) {
      const f = noteFreq(harmN)
      const tied = this.noteLength(track.harm, hi)
      const dur = stepDur * (tied > 1 ? tied * 0.95 : 0.5)
      if (f) this.musicVoice(f, 'square', when, dur, 0.04)
    }
    if (sounding(bassN)) {
      const f = noteFreq(bassN)
      const dur = stepDur * this.noteLength(track.bass, bi) * 0.95
      if (f) this.musicVoice(f, 'triangle', when, dur, 0.2)
    }
    if (drumN) this.musicDrum(drumN, when)

    this.updateEQ(
      sounding(leadN) ? leadN : null,
      sounding(harmN) ? harmN : null,
      sounding(bassN) ? bassN : null,
      drumN === 1 || drumN === 5 ? 1 : drumN ? 2 : 0,
    )
  }

  updateEQ(leadN, harmN, bassN, drumN) {
    const bassE = bassN ? 85 : 22
    const drumE = drumN === 1 ? 92 : drumN === 2 ? 70 : 18
    const harmE = harmN ? 74 : 24
    const leadE = leadN ? 96 : 26
    const seed = (this.stepIdx * 17) % 19
    this.eqLevels = [
      Math.min(100, bassE + (seed % 11)),
      Math.min(100, drumE),
      Math.min(100, Math.round((bassE + harmE) / 2) + (seed % 9)),
      Math.min(100, harmE + (seed % 13)),
      Math.min(100, Math.round((harmE + leadE) / 2)),
      Math.min(100, leadE),
      Math.min(100, leadE - (seed % 15)),
      Math.min(100, harmE + ((seed * 3) % 15)),
      Math.min(100, drumE - (seed % 12)),
      Math.min(100, Math.round((leadE + drumE) / 2)),
      Math.min(100, Math.round(leadE * 0.72) + (seed % 10)),
      Math.min(100, Math.round(harmE * 0.65) + (seed % 14)),
    ]
  }

  startScheduler() {
    this.stopScheduler()
    const track = TRACKS[this.currentTrack]
    if (!track || !this.ctx) return
    const stepDur = 60 / track.bpm / 4
    this.nextStepTime = this.ctx.currentTime + 0.03
    const tick = () => {
      if (!this.ctx) return
      // If the tab was throttled, skip ahead instead of bursting queued notes.
      if (this.nextStepTime < this.ctx.currentTime - 0.2) {
        this.nextStepTime = this.ctx.currentTime + 0.02
      }
      while (this.nextStepTime < this.ctx.currentTime + LOOKAHEAD_S) {
        const idx = this.stepIdx % track.lead.length
        if (!this.muted) this.scheduleStep(track, idx, this.nextStepTime, stepDur)
        this.stepIdx++
        this.nextStepTime += stepDur
        this.notify()
      }
    }
    tick()
    this.scheduler = globalThis.setInterval(tick, SCHEDULER_MS)
  }

  stopScheduler() {
    if (this.scheduler) {
      globalThis.clearInterval(this.scheduler)
      this.scheduler = null
    }
  }

  rampBus(target, seconds) {
    if (!this.musicBus || !this.ctx) return
    const now = this.ctx.currentTime
    const g = this.musicBus.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(target, now + seconds)
  }

  // Begin a track from the top, fading the music bus in to avoid clicks.
  beginTrack(id, fadeIn = true) {
    this.currentTrack = id
    this.stepIdx = 0
    this.playing = true
    this.paused = false
    this.pendingStart = null
    this.fadingOut = false
    if (!this.ensureContext()) {
      this.notify()
      return
    }
    if (this.musicBus) {
      const now = this.ctx.currentTime
      this.musicBus.gain.cancelScheduledValues(now)
      if (fadeIn) {
        this.musicBus.gain.setValueAtTime(0.0001, now)
        this.musicBus.gain.linearRampToValueAtTime(1, now + CROSSFADE_S)
      } else {
        this.musicBus.gain.setValueAtTime(1, now)
      }
    }
    this.startScheduler()
    this.notify()
  }

  // Switch to a track. When music is audible this ramps the music bus down
  // (~150ms), swaps the sequence, then ramps back up (~150ms) so there is no pop.
  requestTrack(id, { userInitiated = false } = {}) {
    if (!TRACKS[id]) return
    const audible = this.playing && Boolean(this.scheduler) && !this.fadingOut
    if (audible) {
      if (this.currentTrack === id) return
      if (!this.ctx || !this.musicBus) {
        this.currentTrack = id
        this.notify()
        return
      }
      const token = ++this.fadeToken
      this.rampBus(0.0001, CROSSFADE_S)
      globalThis.setTimeout(() => {
        if (token !== this.fadeToken) return
        this.stopScheduler()
        this.beginTrack(id, true)
      }, Math.round(CROSSFADE_S * 1000) + 10)
      return
    }
    // Mid fade-out from a pause: cancel it and restart with the new track.
    this.fadeToken++
    if (this.fadingOut) {
      this.stopScheduler()
      this.fadingOut = false
    }
    if (userInitiated) {
      this.gestureUnlocked = true
      this.paused = false
      this.beginTrack(id, true)
      return
    }
    this.currentTrack = id
    this.stepIdx = 0
    if (!this.paused && this.gestureUnlocked && !this.muted) {
      this.beginTrack(id, true)
      return
    }
    // Wait for a user gesture / unmute (or for the user to press play).
    if (!this.paused) this.pendingStart = id
    this.notify()
  }

  // Legacy programmatic track names -> music contexts.
  contextForLegacyName(name) {
    const key = String(name || '').toLowerCase()
    if (key === 'lobby' || key === 'bakery_chill') return ['lobby', 'lobby']
    if (key === 'mud' || key === 'crumb_zero') return ['mud', 'explore']
    if (key === 'burnt_batch') return ['crypt', 'burnt_batch']
    if (key === 'boss' || key === 'boss_rush') return ['crypt', 'boss']
    if (key === 'dungeon' || key === 'sugar_crypt') return ['crypt', 'shallow']
    return null
  }

  // Programmatic track request (legacy callers). Respects Manual Lock and, for
  // Sugar Crypt, defers to the floor/boss/difficulty context the game reports.
  startTrack(name) {
    if (this.manualLock) return
    const key = String(name || '').toLowerCase()
    if ((key === 'dungeon' || key === 'boss' || key === 'sugar_crypt') && this.context.game === 'crypt' && this.contextTrack) {
      this.requestTrack(this.contextTrack)
      return
    }
    const legacy = this.contextForLegacyName(key)
    if (legacy && (key === 'lobby' || key === 'mud' || key === 'crumb_zero' || key === 'burnt_batch')) {
      this.setMusicContext(legacy[0], legacy[1])
      return
    }
    this.requestTrack(resolveTrackId(name))
  }

  selectTrack(name) {
    this.startTrack(name)
  }

  // Context-aware auto switching.
  setMusicContext(game, context) {
    const id = trackForContext(game, context)
    const g = GAME_ALIASES[String(game || '').toLowerCase()] || String(game || 'lobby')
    this.context = { game: g, context: String(context || '') }
    if (!id) {
      this.notify()
      return
    }
    this.contextTrack = id
    if (this.manualLock) {
      this.notify()
      return
    }
    this.requestTrack(id)
  }

  setAutoContext(on) {
    this.manualLock = !on
    if (on && this.contextTrack) this.requestTrack(this.contextTrack, { userInitiated: false })
    this.notify()
  }

  toggleAutoContext() {
    this.setAutoContext(this.manualLock)
  }

  // Jukebox manual picks -> Manual Lock.
  pickTrack(id) {
    this.manualLock = true
    const resolved = resolveTrackId(id)
    if (this.playing && this.currentTrack === resolved && this.scheduler && !this.fadingOut) {
      this.notify()
      return
    }
    this.requestTrack(resolved, { userInitiated: true })
  }

  stopTrack(notify = true) {
    this.fadeToken++
    this.stopScheduler()
    this.playing = false
    this.fadingOut = false
    this.pendingStart = null
    this.eqLevels = [12, 14, 16, 14, 18, 16, 14, 16, 14, 12, 14, 10]
    if (notify) this.notify()
  }

  togglePlay() {
    this.gestureUnlocked = true
    if (this.playing) {
      const token = ++this.fadeToken
      this.playing = false
      this.paused = true
      this.pendingStart = null
      if (this.musicBus && this.ctx) {
        this.fadingOut = true
        this.rampBus(0.0001, 0.08)
        globalThis.setTimeout(() => {
          if (token !== this.fadeToken) return
          this.stopScheduler()
          this.fadingOut = false
        }, 90)
      } else {
        this.stopScheduler()
      }
      this.eqLevels = [12, 14, 16, 14, 18, 16, 14, 16, 14, 12, 14, 10]
      this.notify()
    } else {
      this.paused = false
      this.fadeToken++
      this.fadingOut = false
      this.stopScheduler()
      this.ensureContext()
      this.beginTrack(this.currentTrack || 'bakery_chill', true)
    }
  }

  nextTrack() {
    const idx = JUKEBOX_TRACKS.findIndex((t) => t.id === this.currentTrack)
    const next = JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length]
    this.pickTrack(next.id)
  }

  prevTrack() {
    const idx = JUKEBOX_TRACKS.findIndex((t) => t.id === this.currentTrack)
    const prev = JUKEBOX_TRACKS[(idx - 1 + JUKEBOX_TRACKS.length) % JUKEBOX_TRACKS.length]
    this.pickTrack(prev.id)
  }

  shuffleTrack() {
    const pool = JUKEBOX_TRACKS.filter((t) => t.id !== this.currentTrack)
    const pick = pool[Math.floor(Math.random() * pool.length)] || JUKEBOX_TRACKS[0]
    this.pickTrack(pick.id)
  }

  playSFX(kind) {
    if (this.muted || this.sfxMuted) return
    switch (kind) {
      case 'step':
        this.playTone(210, 'square', 0.035, 0.06, 0, 160)
        break
      case 'hit':
        this.playTone(320, 'square', 0.09, 0.18, 0, 110)
        this.playNoise(0.06, 0.12, 900)
        break
      case 'sweet_splat':
        this.playTone(300, 'square', 0.07, 0.12, 0, 140)
        this.playNoise(0.05, 0.08, 700)
        break
      case 'hurt':
        this.playTone(180, 'sawtooth', 0.14, 0.18, 0, 65)
        break
      case 'loot':
        this.playTone(523.25, 'square', 0.08, 0.16, 0)
        this.playTone(659.25, 'square', 0.08, 0.16, 0.07)
        this.playTone(783.99, 'square', 0.14, 0.18, 0.14)
        break
      case 'shrine':
        this.playTone(440, 'triangle', 0.12, 0.18, 0)
        this.playTone(554.37, 'triangle', 0.12, 0.18, 0.08)
        this.playTone(659.25, 'triangle', 0.18, 0.2, 0.16)
        break
      case 'level_up':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.playTone(f, 'square', 0.11, 0.18, i * 0.075)
        })
        break
      case 'cartridge_insert':
        this.playNoise(0.05, 0.14, 1500)
        this.playTone(330, 'square', 0.07, 0.16, 0.04)
        this.playTone(660, 'square', 0.12, 0.18, 0.11)
        break
      case 'burst':
      case 'cake_burst':
        this.playNoise(0.14, 0.18, 700)
        this.playTone(523.25, 'square', 0.12, 0.22, 0, 140)
        this.playTone(783.99, 'triangle', 0.16, 0.2, 0.05, 220)
        break
      case 'award':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          this.playTone(f, 'square', 0.1, 0.18, i * 0.065)
        })
        break
      case 'game_over':
        [392.0, 349.23, 311.13, 261.63].forEach((f, i) => {
          this.playTone(f, 'sawtooth', 0.2, 0.16, i * 0.17)
        })
        break
      case 'terminal':
        this.playTone(880, 'square', 0.025, 0.05)
        break
      case 'swing':
        this.playTone(460, 'triangle', 0.05, 0.09, 0, 190)
        break
      case 'crit':
        this.playNoise(0.08, 0.16, 1400)
        this.playTone(660, 'square', 0.07, 0.2, 0, 990)
        this.playTone(1046.5, 'square', 0.11, 0.18, 0.055)
        break
      case 'bolt':
        this.playTone(980, 'sawtooth', 0.11, 0.14, 0, 260)
        this.playTone(620, 'square', 0.08, 0.1, 0.03, 180)
        break
      case 'secret':
        [392.0, 440.0, 493.88, 587.33, 783.99].forEach((f, i) => {
          this.playTone(f, 'triangle', 0.1, 0.18, i * 0.07)
        })
        break
      case 'merchant':
        this.playTone(587.33, 'square', 0.07, 0.14, 0)
        this.playTone(880.0, 'square', 0.13, 0.16, 0.075)
        break
      case 'key':
        this.playTone(880, 'triangle', 0.06, 0.14, 0)
        this.playTone(1174.66, 'triangle', 0.12, 0.16, 0.06)
        break
      case 'unlock':
        this.playNoise(0.05, 0.12, 1600)
        this.playTone(330, 'square', 0.06, 0.14, 0.03)
        this.playTone(523.25, 'square', 0.1, 0.16, 0.09)
        break
      case 'shield':
        this.playTone(392, 'triangle', 0.1, 0.15, 0, 587.33)
        this.playTone(783.99, 'triangle', 0.14, 0.15, 0.08)
        break
      case 'blink':
        this.playTone(260, 'square', 0.09, 0.13, 0, 1046.5)
        break
      case 'boss_roar':
        this.playNoise(0.18, 0.2, 420)
        this.playTone(140, 'sawtooth', 0.24, 0.2, 0, 55)
        break
      case 'demon_growl':
        this.playNoise(0.08, 0.12, 550)
        this.playTone(170, 'sawtooth', 0.12, 0.14, 0, 82)
        break
      case 'burn':
        this.playNoise(0.09, 0.13, 1800)
        this.playTone(240, 'sawtooth', 0.08, 0.1, 0, 120)
        break
      case 'poison':
        this.playTone(220, 'triangle', 0.09, 0.12, 0, 150)
        this.playTone(185, 'triangle', 0.09, 0.11, 0.06, 130)
        break
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5, 987.77, 1318.5].forEach((f, i) => {
          this.playTone(f, 'square', 0.14, 0.2, i * 0.085)
        })
        break
      default:
        break
    }
  }
}

export const chiptune = new ChiptuneEngine()
