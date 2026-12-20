// The companions, drawn from shapes. `t` runs from 0 to 1 over one animation loop.
import type { Species } from "../../src/core/pet.ts"
import type { Pose } from "../../src/core/pose.ts"
import type { Point, Shape } from "./shapes.ts"

const ink = "#141c2c"
const white = "#ffffff"
const cyan = "#4ee6ff"
const pink = "#ff6fae"
const red = "#ff4d5a"
const gold = "#ffd04a"
const green = "#4be38a"
const steel = "#aebccb"

const wave = (t: number, offset = 0) => Math.sin((t + offset) * Math.PI * 2)

const oval = (x: number, y: number, rx: number, ry: number, color: string, outline = false): Shape => ({
  kind: "ellipse", x, y, rx, ry, color, outline,
})
const poly = (color: string, points: Point[], outline = false): Shape => ({ kind: "poly", points, color, outline })
const line = (color: string, points: Point[], from: number, to = from, outline = false): Shape => ({
  kind: "line", points, from, to, color, outline,
})

interface Scene {
  t: number
  pose: Pose
  /** Vertical movement of the body: breathing, typing bounce or a jump. */
  dy: number
  /** Horizontal shiver while panicking. */
  dx: number
}

function scene(pose: Pose, t: number): Scene {
  const dy =
    pose === "success" ? -Math.abs(wave(t)) * 4
    : pose === "work" ? wave(t * 2) * 1.2
    : wave(t) * 1.5
  return { t, pose, dy, dx: pose === "error" ? wave(t * 4) * 1.6 : 0 }
}

function eye({ t, pose }: Scene, x: number, y: number, size: number, iris: string, side: number): Shape[] {
  if (pose === "success") {
    return [line(ink, [[x - size, y + 2], [x, y - size * 0.6], [x + size, y + 2]], 1.8)]
  }
  if (pose === "error") {
    const spin = t * Math.PI * 2 * side
    const spiral = Array.from({ length: 18 }, (_, i): Point => {
      const angle = i * 0.75 + spin
      return [x + Math.cos(angle) * i * size * 0.052, y + Math.sin(angle) * i * size * 0.052]
    })
    return [oval(x, y, size, size, white, true), line(ink, spiral, 0.9)]
  }
  // A blink near the end of the idle loop.
  if (pose === "idle" && t > 0.84) return [line(ink, [[x - size, y], [x + size, y]], 1.6)]
  const lookX = pose === "work" ? wave(t * 2) * 1.8 : pose === "think" ? 2 : 0
  const lookY = pose === "work" ? 2 : pose === "think" ? -2.5 : 0.5
  const shapes = [
    oval(x, y, size, size, white, true),
    oval(x + lookX, y + lookY, size * 0.72, size * 0.72, iris),
    oval(x + lookX, y + lookY, size * 0.42, size * 0.42, ink),
    oval(x + lookX - 1.8, y + lookY - 2, size * 0.24, size * 0.24, white),
  ]
  return shapes
}

function mouth({ pose, t }: Scene, x: number, y: number): Shape[] {
  if (pose === "success") return [oval(x, y + 1, 5, 3.5 + Math.abs(wave(t)), "#7a2236", true), oval(x, y + 3, 3, 1.6, pink)]
  if (pose === "error") return [oval(x, y + 1.5, 3.5, 3 + wave(t * 4), "#7a2236", true)]
  if (pose === "think") return [line(ink, [[x - 3, y + 1], [x + 3, y]], 1)]
  return [line(ink, [[x - 4, y], [x - 1.5, y + 2], [x, y], [x + 1.5, y + 2], [x + 4, y]], 0.9)]
}

/** Things around the character that tell the pose apart at a glance. */
function effects({ pose, t }: Scene): Shape[] {
  if (pose === "think") {
    const shown = Math.floor(t * 4)
    return [
      oval(80, 27, 2.5, 2.5, cyan),
      oval(86, 18, 3.5, 3.5, cyan),
      oval(91, 8, 6, 6, cyan),
    ].slice(0, shown)
  }
  if (pose === "error") {
    const rise = (offset: number) => (t + offset) % 1
    return [
      ...[0, 0.5].map((offset) => oval(86 + rise(offset) * 8, 28 - rise(offset) * 24, 2 + rise(offset) * 5, 2 + rise(offset) * 5, "#8a94a6")),
      poly(t % 0.5 < 0.25 ? red : gold, [[11, 6], [21, 24], [1, 24]], true),
      line(ink, [[11, 12], [11, 17]], 1.3),
      oval(11, 21, 1.4, 1.4, ink),
    ]
  }
  if (pose === "success") {
    const colors = [gold, cyan, pink, green, white]
    const confetti = Array.from({ length: 14 }, (_, i) => {
      const x = (i * 37 + 5) % 100
      const y = ((i * 23) % 60 + t * 60) % 60
      return oval(x, y, 1.8, 1.8, colors[i % colors.length]!)
    })
    const spark = 3 + Math.abs(wave(t)) * 5
    return [
      ...confetti,
      line(gold, [[88 - spark, 30], [88 + spark, 30]], 1.2),
      line(gold, [[88, 30 - spark], [88, 30 + spark]], 1.2),
    ]
  }
  return []
}

/** A hovering bug that the companions hunt while tools run. */
function bug(x: number, y: number, t: number): Shape[] {
  const flap = Math.abs(wave(t * 3)) * 5
  return [
    oval(x - 5, y - 4 - flap / 2, 4, 2 + flap / 2, cyan),
    oval(x + 5, y - 4 - flap / 2, 4, 2 + flap / 2, cyan),
    oval(x, y, 5, 4, "#8c3b6e", true),
    oval(x - 2, y - 1, 1.3, 1.3, pink),
    oval(x + 2, y - 1, 1.3, 1.3, pink),
  ]
}

function laptop({ t }: Scene): Shape[] {
  const code = [0, 1, 2].map((row) => {
    const y = 82 + row * 4.5
    const width = 8 + ((Math.floor(t * 8) + row * 3) % 5) * 5
    return line([green, cyan, pink][row]!, [[34, y], [34 + width, y]], 1.1)
  })
  return [
    poly("#1d2a42", [[27, 77], [73, 77], [76, 95], [24, 95]], true),
    ...code,
    line(steel, [[18, 96], [82, 96]], 2.6, 2.6, true),
  ]
}

/** Two paws that alternate while typing and go up when celebrating. */
function paws(s: Scene, color: string, y: number): Shape[] {
  const { pose, t, dx, dy } = s
  return [-1, 1].map((side) => {
    if (pose === "success") {
      return line(color, [[50 + side * 14, 68 + dy], [50 + side * 31, 46 + dy + wave(t * 2) * 3]], 4.5, 4, true)
    }
    if (pose === "error") return line(color, [[50 + side * 18, 70 + dy], [50 + side * 27 + dx, 48 + dy]], 4.5, 4, true)
    if (pose === "think" && side === 1) return line(color, [[68, 74 + dy], [59, 62 + dy + wave(t) * 1.5]], 4.5, 4, true)
    const tap = pose === "work" ? Math.max(0, wave(t * 4, side > 0 ? 0.5 : 0)) * 5 : 0
    return oval(50 + side * 12 + dx, y - tap, 7, 4.5, color, true)
  })
}

function fox(s: Scene): Shape[] {
  const { t, pose, dx, dy } = s
  const orange = pose === "error" ? "#ff6a3d" : "#f08a2e"
  const dark = "#7a3b1e"
  const cream = "#fff0d6"
  const x = 50 + dx
  const wag = pose === "error" ? wave(t * 3) * 3 : wave(t, 0.25) * (pose === "success" ? 9 : 5)
  const tail: Point[] = [[62, 86], [80, 88], [89, 76], [88 + wag, 60]]
  const ear = (side: number): Shape[] => {
    const tip = pose === "think" && side === 1 ? wave(t) * 3 : pose === "error" ? side * 5 : 0
    return [
      poly(orange, [[x + side * 8, 24 + dy], [x + side * 28 + tip, 3 + dy], [x + side * 29, 36 + dy]], true),
      poly(cream, [[x + side * 15, 24 + dy], [x + side * 24 + tip, 12 + dy], [x + side * 25, 30 + dy]]),
      poly(dark, [[x + side * 23, 8 + dy], [x + side * 28 + tip, 3 + dy], [x + side * 28.5, 13 + dy]]),
    ]
  }
  return [
    line(orange, tail, 6, 11, true),
    oval(88 + wag, 58, 9, 11, "#c9f6ff", true),
    line(cyan, [[68, 87], [80, 86], [85, 77]], 1.1),
    oval(x, 76 + dy, 19, 19, orange, true),
    oval(x, 80 + dy, 11, 14, cream),
    line(cyan, [[x - 16, 70 + dy], [x - 11, 76 + dy], [x - 13, 84 + dy]], 1),
    ...ear(-1),
    ...ear(1),
    oval(x, 40 + dy, 28, 23, orange, true),
    poly(cream, [[x - 29, 43 + dy], [x - 8, 45 + dy], [x, 62 + dy], [x - 18, 60 + dy]]),
    poly(cream, [[x + 29, 43 + dy], [x + 8, 45 + dy], [x, 62 + dy], [x + 18, 60 + dy]]),
    oval(x, 53 + dy, 13, 9, cream),
    line("#4a5873", [[x - 28, 36 + dy], [x + 28, 36 + dy]], 2.4),
    ...eye(s, x - 12, 38 + dy, 9, "#2fbfd0", -1),
    ...eye(s, x + 12, 38 + dy, 9, "#2fbfd0", 1),
    oval(x, 50 + dy, 3.5, 2.6, ink),
    ...mouth(s, x, 56 + dy),
    ...(pose === "work" ? [...laptop(s), ...paws(s, steel, 77), ...bug(86, 24 + wave(t) * 6, t)] : paws(s, steel, 92)),
  ]
}

function cat(s: Scene): Shape[] {
  const { t, pose, dx, dy } = s
  const fur = "#fbf3e4"
  const orange = "#f2a03d"
  const grey = "#5d6577"
  const x = 50 + dx
  const swing = wave(t) * (pose === "success" ? 9 : 5)
  const puff = pose === "error" ? 3 : 0
  const tail: Point[] = [[64, 86], [82, 84], [87, 68], [82 + swing / 2, 52], [88 + swing, 42]]
  const ear = (side: number, color: string): Shape[] => [
    poly(color, [[x + side * 7, 22 + dy], [x + side * 25, 7 + dy + (pose === "error" ? 5 : 0)], [x + side * 28, 35 + dy]], true),
    poly("#ff9db4", [[x + side * 14, 22 + dy], [x + side * 23, 14 + dy], [x + side * 24, 29 + dy]]),
  ]
  const whiskers = [-1, 1].flatMap((side) =>
    [-3, 3].map((tilt) => line(cyan, [[x + side * 17, 50 + dy], [x + side * 36, 50 + tilt + dy + wave(t) * 0.8]], 0.7)),
  )
  return [
    line(grey, tail, 5 + puff, 4 + puff, true),
    oval(88 + swing, 42, 5, 6, cyan, true),
    oval(x, 76 + dy, 19 + puff, 19, fur, true),
    oval(x - 11, 74 + dy, 8, 9, orange),
    oval(x + 12, 82 + dy, 7, 7, grey),
    ...ear(-1, orange),
    ...ear(1, grey),
    oval(x, 40 + dy, 29 + puff, 23, fur, true),
    oval(x - 17, 29 + dy, 12, 10, orange),
    oval(x + 18, 30 + dy, 11, 11, grey),
    oval(x + 27, 38 + dy, 6, 10, "#2b6f8f", true),
    oval(x + 27, 38 + dy, 3, 6, cyan),
    ...eye(s, x - 11, 41 + dy, 8.5, "#2fbfd0", -1),
    ...eye(s, x + 11, 41 + dy, 8.5, "#e8a51e", 1),
    oval(x, 50 + dy, 2.8, 2, "#e86b8a"),
    ...mouth(s, x, 54 + dy),
    ...whiskers,
    line(cyan, [[x - 15, 62 + dy], [x, 65 + dy], [x + 15, 62 + dy]], 2.2, 2.2, true),
    oval(x + wave(t) * 2, 68 + dy, 4, 4, gold, true),
    ...(pose === "work" ? [...laptop(s), ...paws(s, fur, 77), ...bug(86, 24 + wave(t) * 6, t)] : paws(s, fur, 92)),
  ]
}

function chameleon(s: Scene): Shape[] {
  const { t, pose, dx, dy } = s
  const panic = pose === "error"
  const skin = panic ? "#d9707a" : "#35c9a5"
  const light = panic ? "#f3a2a2" : "#8ee88a"
  const belly = panic ? "#f6c3b8" : "#c8f39a"
  // The stripes cycle colour, like a chameleon should.
  const stripes = panic ? [red, red, red] : [cyan, gold, pink]
  const shift = Math.floor(t * 3)
  const x = 46 + dx
  const coil = wave(t) * (pose === "success" ? 0.5 : 0.25)
  const tail = Array.from({ length: 26 }, (_, i): Point => {
    const angle = 2.6 - i * 0.29 + coil
    const radius = 17 - i * 0.56
    return [79 + Math.cos(angle) * radius, 70 + Math.sin(angle) * radius]
  })
  const crest = [0, 1, 2].map((i) =>
    poly(stripes[(i + shift) % 3]!, [[x - 24 + i * 3, 30 - i * 9 + dy], [x - 25 + i * 9, 10 - i * 4 + dy], [x - 10 + i * 8, 24 - i * 6 + dy]], true),
  )
  const tongue = Math.max(0, wave(t))
  return [
    line(skin, [[52, 82], [66, 86], tail[0]!], 7, 6, true),
    line(skin, tail, 6, 2.2, true),
    oval(x, 73 + dy, 18, 20, skin, true),
    oval(x + 2, 77 + dy, 10, 15, belly),
    ...[0, 1, 2].map((i) => line(stripes[(i + shift) % 3]!, [[x - 17, 66 + i * 8 + dy], [x - 9, 68 + i * 8 + dy]], 1.8)),
    ...crest,
    oval(x + 2, 40 + dy, 27, 22, skin, true),
    poly(skin, [[x - 6, 19 + dy], [x + 16, 5 + dy], [x + 25, 30 + dy]], true),
    line(stripes[(shift + 1) % 3]!, [[x - 1, 20 + dy], [x + 15, 11 + dy]], 1.8),
    oval(x + 12, 52 + dy, 18, 10, light, true),
    oval(x - 6, 36 + dy, 15, 15, light, true),
    ...eye(s, x - 6, 36 + dy, 10.5, "#1f9bb5", -1),
    ...eye(s, x + 24, 35 + dy, 6.5, "#1f9bb5", 1),
    oval(x + 27, 48 + dy, 1.2, 1.2, ink),
    ...mouth(s, x + 17, 55 + dy),
    ...(pose === "work"
      ? [
          line(pink, [[x + 22, 56 + dy], [x + 22 + tongue * 19, 56 + dy - tongue * 30]], 2.2, 3, true),
          ...bug(87, 22 + (tongue > 0.9 ? wave(t * 6) * 3 : 0), t),
          ...paws(s, light, 93),
        ]
      : paws(s, light, 93)),
  ]
}

function octopus(s: Scene): Shape[] {
  const { t, pose, dx, dy } = s
  const skin = pose === "error" ? "#b566c4" : "#8b6ee8"
  const light = "#b79cff"
  const x = 50 + dx
  const speed = pose === "work" || pose === "error" ? 2 : 1
  const arms = [-3, -2, -1, 1, 2, 3].flatMap((n) => {
    const side = Math.sign(n)
    const rank = Math.abs(n)
    const sway = wave(t * speed, rank * 0.23 + (side > 0 ? 0.4 : 0))
    const lifted = rank === 3 && (pose === "success" || pose === "error" || pose === "work")
    const points: Point[] = lifted
      ? [[x + side * 16, 60 + dy], [x + side * 34, 62 + dy], [x + side * 39, 46 + sway * 5 + dy], [x + side * 34 + sway * 4, 36 + dy]]
      : [[x + side * rank * 6, 60 + dy], [x + side * rank * 10, 76], [x + side * rank * 12 + sway * 4, 90 - rank * 2], [x + side * rank * 14 + sway * 5, 84 + sway * 6]]
    return [line(skin, points, 6.5, 2.2, true), ...points.slice(1, 3).map(([px, py]) => oval(px, py + 1, 1.5, 1.5, "#7ee3ff"))]
  })
  const tools: Shape[] =
    pose === "idle"
      ? [
          poly(white, [[9, 70], [21, 70], [20, 84], [10, 84]], true),
          line(white, [[8, 73], [5, 77], [9, 80]], 1.4),
          oval(15, 71, 5, 2, "#8a5a32"),
          line(steel, [[13 + wave(t) * 2, 66], [15 - wave(t) * 2, 60]], 1),
        ]
      : pose === "work"
        ? [...laptop(s), ...bug(87, 20 + wave(t) * 6, t)]
        : []
  return [
    ...arms,
    oval(x, 37 + dy, 29, 30, skin, true),
    oval(x - 8, 17 + dy, 10, 6, light),
    line(pose === "think" && t % 0.5 < 0.25 ? gold : cyan, [[x + 3, 9 + dy], [x + 11, 14 + dy], [x + 12, 22 + dy], [x + 19, 24 + dy]], 1.1),
    line("#3a4a72", [[x - 29, 40 + dy], [x - 27, 18 + dy], [x - 12, 7 + dy]], 2.4, 2.4, true),
    oval(x - 29, 43 + dy, 6, 10, "#3a4a72", true),
    oval(x + 29, 43 + dy, 6, 10, "#3a4a72", true),
    oval(x - 30, 43 + dy, 2.5, 5, cyan),
    oval(x + 30, 43 + dy, 2.5, 5, cyan),
    ...eye(s, x - 12, 42 + dy, 9.5, "#3d8bff", -1),
    ...eye(s, x + 12, 42 + dy, 9.5, "#3d8bff", 1),
    oval(x - 20, 54 + dy, 4, 2.2, pink),
    oval(x + 20, 54 + dy, 4, 2.2, pink),
    ...mouth(s, x, 55 + dy),
    ...tools,
  ]
}

function dragon(s: Scene): Shape[] {
  const { t, pose, dx, dy } = s
  const panic = pose === "error"
  const skin = "#4a6590"
  const belly = "#b9efb0"
  const horn = "#d3dbe8"
  const membrane = panic ? "#d9605a" : "#2fbfa6"
  const spike = panic ? "#ff8a5a" : "#4ee6c0"
  const x = 48 + dx
  // Wings beat fastest while hunting and celebrating.
  const flap = wave(t * (pose === "work" || pose === "success" ? 2 : 1)) * (pose === "idle" || pose === "think" ? 4 : 8)
  const wing = (side: number): Shape[] => {
    const root: Point = [x + side * 10, 66 + dy]
    const elbow: Point = [x + side * 27, 38 + dy - flap]
    const tip: Point = [x + side * 47, 36 + dy - flap * 1.6]
    return [
      poly(membrane, [root, elbow, tip, [x + side * 42, 56 + dy - flap], [x + side * 37, 52 + dy - flap * 0.7], [x + side * 31, 66 + dy - flap * 0.5], [x + side * 25, 61 + dy]], true),
      line(skin, [root, elbow, tip], 2.6, 1.4),
      line(cyan, [[x + side * 19, 56 + dy], [x + side * 29, 49 + dy - flap], [x + side * 37, 44 + dy - flap]], 0.7),
    ]
  }
  const swing = wave(t, 0.3) * 4
  const tail: Point[] = [[x + 8, 86], [x + 25, 91], [x + 37, 83], [x + 38 + swing, 70]]
  const horns = (side: number): Shape[] => [
    line(horn, [[x + side * 14, 24 + dy], [x + side * 21, 13 + dy], [x + side * 31, 9 + dy]], 4, 1, true),
    poly(spike, [[x + side * 24, 36 + dy], [x + side * 37, 30 + dy + (panic ? 5 : 0)], [x + side * 27, 46 + dy]], true),
  ]
  const breath = Math.max(0, wave(t))
  return [
    ...wing(-1),
    ...wing(1),
    line(skin, tail, 7, 3, true),
    poly("#8a9bb8", [[x + 33 + swing, 70], [x + 43 + swing, 70], [x + 43 + swing, 60], [x + 33 + swing, 60]], true),
    line(panic ? red : green, [[x + 36 + swing, 60], [x + 36 + swing, 55]], 1.2),
    line(panic ? red : green, [[x + 40 + swing, 60], [x + 40 + swing, 55]], 1.2),
    oval(x, 75 + dy, 18, 20, skin, true),
    oval(x, 79 + dy, 10, 15, belly),
    ...[72, 79, 86].map((y) => line("#7fc98a", [[x - 7, y + dy], [x, y + 2 + dy], [x + 7, y + dy]], 0.7)),
    ...horns(-1),
    ...horns(1),
    poly(spike, [[x - 7, 22 + dy], [x, 6 + dy], [x + 7, 22 + dy]], true),
    oval(x, 39 + dy, 27, 21, skin, true),
    oval(x, 52 + dy, 15, 9, "#6d8cb8", true),
    ...eye(s, x - 12, 37 + dy, 9, "#35b86b", -1),
    ...eye(s, x + 12, 37 + dy, 9, "#35b86b", 1),
    oval(x - 5, 49 + dy, 1.3, 1.3, ink),
    oval(x + 5, 49 + dy, 1.3, 1.3, ink),
    ...mouth(s, x, 56 + dy),
    ...(pose === "idle"
      ? [0, 0.5].map((offset) => {
          const rise = (t + offset) % 1
          return oval(x + 17 + rise * 9, 52 - rise * 16, 1 + rise * 2.5, 1 + rise * 2.5, green)
        })
      : []),
    ...(pose === "work"
      ? [
          // Code breath: a green flame that reaches for the bug.
          line(green, [[x + 10, 56 + dy], [x + 14 + breath * 22, 55 + dy - breath * 26]], 1.5, 3 + breath * 4),
          line("#d8ffb0", [[x + 10, 56 + dy], [x + 12 + breath * 17, 55 + dy - breath * 20]], 0.8, 1 + breath * 2),
          ...bug(87, 22 + (breath > 0.9 ? wave(t * 6) * 3 : 0), t),
          ...paws(s, skin, 93),
        ]
      : paws(s, skin, 93)),
  ]
}

/** A small round-winged bat that keeps Hex company. */
function bat(x: number, y: number, t: number, eyes: string): Shape[] {
  const flap = wave(t * 2) * 4
  const wing = (side: number) =>
    poly("#6b4a9e", [[x + side * 3, y], [x + side * 13, y - 6 - flap], [x + side * 11, y + 1 - flap / 2], [x + side * 8, y - 1], [x + side * 6, y + 4]], true)
  return [
    wing(-1),
    wing(1),
    oval(x, y, 5, 5, "#3a2a58", true),
    oval(x - 2, y - 1, 1.4, 1.4, eyes),
    oval(x + 2, y - 1, 1.4, 1.4, eyes),
  ]
}

function hex(s: Scene): Shape[] {
  const { t, pose, dx, dy } = s
  const skin = "#ffe0d0"
  const hair = "#3b2a55"
  const shine = "#7a4fa3"
  const dress = "#453a66"
  const violet = "#b46bff"
  const x = 46 + dx
  const sway = wave(t, 0.2) * (pose === "success" ? 4 : 2)
  const tail = (side: number): Shape[] => {
    const lift = pose === "error" ? -10 : pose === "success" ? -4 : 0
    const points: Point[] = [[x + side * 23, 22 + dy], [x + side * 37, 36 + dy + lift / 2], [x + side * 35 + sway, 56 + dy + lift], [x + side * 41 + sway, 68 + dy + lift * 1.5]]
    return [line(hair, points, 9, 2, true), line(shine, points.slice(1), 2.5, 0.8)]
  }
  const clip = (side: number) =>
    poly(violet, [[x + side * 17, 16 + dy], [x + side * 34, 6 + dy], [x + side * 30, 15 + dy], [x + side * 33, 20 + dy], [x + side * 25, 20 + dy]], true)
  const leg = (side: number): Shape[] => [
    line("#5a4d7d", [[x + side * 7, 82 + dy], [x + side * 8, 91]], 4.5, 4, true),
    ...(side < 0 ? [83, 87].map((y) => line(white, [[x - 11, y + dy / 2], [x - 4, y + dy / 2]], 1)) : []),
    line("#3c3358", [[x + side * 8, 92], [x + side * 12, 95]], 4.5, 4.5, true),
    oval(x + side * 8, 91, 1.2, 1.2, violet),
  ]
  const arm = (side: number): Point[] => {
    if (pose === "error") return [[x + side * 10, 64 + dy], [x + side * 24, 57 + dy], [x + side * 23, 34 + dy]]
    if (pose === "success" && side === -1) return [[x - 10, 64 + dy], [x - 23, 66 + dy], [x - 27, 52 + dy + wave(t * 2) * 2]]
    if (pose === "think" && side === 1) return [[x + 10, 64 + dy], [x + 20, 70 + dy], [x + 13, 57 + dy + wave(t)]]
    if (pose === "work" && side === 1) return [[x + 10, 64 + dy], [x + 20, 67 + dy], [x + 27, 61 + dy + wave(t * 2)]]
    return [[x + side * 10, 64 + dy], [x + side * 17, 72 + dy], [x + side * 16, 79 + dy]]
  }
  const sleeve = (side: number): Shape[] => {
    const points = arm(side)
    const hand = points[2]!
    return [
      line(skin, points, 3.4, 2.8, true),
      oval(x + side * 11, 65 + dy, 6, 5, dress, true),
      oval(hand[0], hand[1], 3.6, 3.6, skin, true),
    ]
  }
  const circle = (): Shape[] => {
    const turn = t * Math.PI * 0.4
    const at = (i: number): Point => {
      const angle = turn + (i * Math.PI * 4) / 5
      return [14 + Math.cos(angle) * 12, 30 + Math.sin(angle) * 12]
    }
    const ring = Array.from({ length: 21 }, (_, i): Point => [14 + Math.cos((i / 20) * Math.PI * 2) * 14, 30 + Math.sin((i / 20) * Math.PI * 2) * 14])
    return [line(violet, ring, 0.8), line("#d9a6ff", Array.from({ length: 6 }, (_, i) => at(i)), 0.6)]
  }
  const bolt = Math.max(0, wave(t))
  const wand: Shape[] = [
    line(violet, [[x + 23, 65 + dy], [x + 36, 52 + dy]], 1.6, 1.6, true),
    oval(x + 37, 50 + dy, 3.5 + bolt, 3.5 + bolt, "#e7b8ff", true),
    ...(bolt > 0.3 ? [line(cyan, [[x + 39, 47 + dy], [x + 36, 40 + dy], [x + 43, 36 + dy], [84, 30]], 1.2)] : []),
    ...bug(86, 24 + wave(t * 3) * (bolt > 0.8 ? 3 : 1), t),
  ]
  const mug: Shape[] = [
    poly(white, [[x + 13, 74 + dy], [x + 23, 74 + dy], [x + 22, 85 + dy], [x + 14, 85 + dy]], true),
    oval(x + 18, 79 + dy, 2.6, 2.4, ink),
    line(steel, [[x + 17 + wave(t) * 2, 71 + dy], [x + 19 - wave(t) * 2, 66 + dy]], 0.8),
  ]
  return [
    ...(pose === "think" ? circle() : []),
    oval(x, 36 + dy, 29, 28, hair, true),
    ...tail(-1),
    ...tail(1),
    ...leg(-1),
    ...leg(1),
    poly(dress, [[x - 9, 60 + dy], [x + 9, 60 + dy], [x + 12, 70 + dy], [x + 23, 84 + dy], [x - 23, 84 + dy], [x - 12, 70 + dy]], true),
    line(violet, [[x - 20, 80 + dy], [x - 10, 83 + dy], [x, 80 + dy], [x + 10, 83 + dy], [x + 20, 80 + dy]], 0.9),
    line(violet, [[x - 4, 64 + dy], [x + 4, 68 + dy], [x - 4, 72 + dy]], 0.8),
    line(violet, [[x + 4, 64 + dy], [x - 4, 68 + dy], [x + 4, 72 + dy]], 0.8),
    ...sleeve(-1),
    oval(x, 40 + dy, 23, 21, skin, true),
    // Blunt bangs and the locks that frame the face.
    poly(hair, [[x - 26, 40 + dy], [x - 24, 18 + dy], [x - 10, 8 + dy], [x + 10, 8 + dy], [x + 24, 18 + dy], [x + 26, 40 + dy], [x + 20, 31 + dy], [x + 13, 28 + dy], [x + 7, 32 + dy], [x, 28 + dy], [x - 7, 32 + dy], [x - 13, 28 + dy], [x - 20, 31 + dy]], true),
    line(shine, [[x - 17, 18 + dy], [x - 5, 12 + dy], [x + 8, 13 + dy]], 1.6, 0.8),
    line(hair, [[x - 22, 30 + dy], [x - 23, 47 + dy], [x - 19, 57 + dy]], 3.5, 1),
    line(hair, [[x + 22, 30 + dy], [x + 23, 47 + dy], [x + 19, 57 + dy]], 3.5, 1),
    clip(-1),
    clip(1),
    ...eye(s, x - 10, 40 + dy, 7.5, "#a24dff", -1),
    ...eye(s, x + 10, 40 + dy, 7.5, "#22c9e0", 1),
    ...(pose === "success" ? [] : [line(ink, [[x - 17, 31 + dy], [x - 5, 33 + dy]], 1), line(ink, [[x + 17, 31 + dy], [x + 5, 33 + dy]], 1)]),
    oval(x - 16, 49 + dy, 3.5, 2, pink),
    oval(x + 16, 49 + dy, 3.5, 2, pink),
    ...mouth(s, x, 51 + dy),
    line(ink, [[x - 7, 60 + dy], [x, 61 + dy], [x + 7, 60 + dy]], 1.4),
    oval(x, 63 + dy, 2, 2.4, violet, true),
    ...sleeve(1),
    ...(pose === "idle" ? [...mug, ...bat(85, 26 + wave(t) * 4, t, cyan)] : []),
    ...(pose === "work" ? wand : []),
    ...(pose === "error" ? bat(84, 74 + wave(t * 3) * 3, t * 2, gold) : []),
    ...(pose === "success"
      ? [line(skin, [[x - 27, 50 + dy], [x - 32, 41 + dy]], 1.6, 1.3, true), line(skin, [[x - 27, 50 + dy], [x - 25, 40 + dy]], 1.6, 1.3, true)]
      : []),
  ]
}

/** A tall anime eye: lashes, a two-tone iris and two highlights. */
function animeEye(s: Scene, x: number, y: number, iris: string, light: string, side: number): Shape[] {
  if (s.pose === "success" || s.pose === "error" || (s.pose === "idle" && s.t > 0.84)) {
    return eye(s, x, y, 5.5, iris, side)
  }
  const lookX = s.pose === "work" ? 1.2 : s.pose === "think" ? 1.5 : 0
  const lookY = s.pose === "think" ? -1.2 : 0.6
  return [
    oval(x, y, 5.2, 6.4, white),
    oval(x + lookX, y + lookY, 4.2, 5.4, iris, true),
    oval(x + lookX, y + lookY + 2.2, 2.8, 2.4, light),
    oval(x + lookX, y + lookY - 0.4, 1.8, 2.6, ink),
    oval(x + lookX - 1.5, y + lookY - 2.4, 1.5, 1.7, white),
    oval(x + lookX + 1.6, y + lookY + 2.2, 0.8, 0.8, white),
    line(ink, [[x - side * 5.5, y - 4.5], [x, y - 7], [x + side * 6, y - 5], [x + side * 8, y - 7]], 1.4, 0.7),
  ]
}

/** The long-limbed anime girl: every pose is a different scene. */
function anime(s: Scene): Shape[] {
  const { t, pose, dx } = s
  const skin = "#ffe3d3"
  const hair = "#453063"
  const tips = "#8a4fc0"
  const dress = "#4a3f6e"
  const frill = "#6a5a9a"
  const sock = "#6d628c"
  const boot = "#3c3358"
  const violet = "#b46bff"
  const seated = pose === "idle" || pose === "think" || pose === "success"
  const kneel = pose === "error"
  // The head and torso sit lower when she kneels.
  const dy = s.dy * 0.7 + (kneel ? 7 : 0)
  const x = (pose === "work" ? 36 : 47) + dx
  const sway = wave(t, 0.25) * 2.5

  const twin = (side: number): Shape[] => {
    const lift = pose === "work" ? -side * 4 : pose === "success" ? -3 : 0
    const points: Point[] = [[x + side * 17, 17 + dy], [x + side * 29, 27 + dy + lift], [x + side * 30 + sway, 45 + dy + lift], [x + side * 35 + sway, 58 + dy + lift], [x + side * 31 + sway * 1.5, 66 + dy + lift]]
    return [
      line(hair, points.slice(0, 4), 7.5, 3, true),
      line(tips, points.slice(2), 3.5, 0.8),
      line("#6b4a94", points.slice(1, 4), 1.4, 0.5),
      poly(violet, [[x + side * 15, 13 + dy], [x + side * 29, 2 + dy], [x + side * 26, 11 + dy], [x + side * 31, 16 + dy], [x + side * 21, 18 + dy]], true),
    ]
  }
  const leg = (points: Point[], striped: boolean): Shape[] => {
    const knee = points[1]!
    const foot = points[2]!
    const along = (k: number): Point => [knee[0] + (foot[0] - knee[0]) * k, knee[1] + (foot[1] - knee[1]) * k]
    return [
      line(skin, [points[0]!, knee], 3.6, 3, true),
      line(sock, [knee, foot], 3.2, 2.8, true),
      ...(striped ? [0.15, 0.4, 0.65].map((k) => line(white, [along(k), along(k + 0.08)], 2.8)) : []),
      line(boot, [along(0.7), foot, [foot[0] + (foot[0] < x ? -4 : 4), foot[1] + 1]], 3.8, 4.2, true),
      oval(foot[0], foot[1] - 2, 1, 1, violet),
    ]
  }
  const legs: Shape[] = kneel
    ? [...leg([[x - 6, 76], [x - 20, 92], [x - 6, 94]], true), ...leg([[x + 6, 76], [x + 20, 92], [x + 6, 94]], false)]
    : seated
      ? [...leg([[x - 6, 69 + dy], [x - 22, 76 + dy], [x - 19 + wave(t) * 1.5, 93]], true), ...leg([[x + 6, 69 + dy], [x + 22, 73 + dy], [x + 15 - wave(t) * 1.5, 90]], false)]
      : [...leg([[x - 5, 68 + dy], [x - 12, 79 + dy], [x - 18, 94]], true), ...leg([[x + 5, 68 + dy], [x + 13, 79 + dy], [x + 19, 94]], false)]

  const arm = (side: number): [Point, Point, Point] => {
    const shoulder: Point = [x + side * 8, 55 + dy]
    if (kneel) return [shoulder, [x + side * 22, 49 + dy], [x + side * 20, 26 + dy]]
    if (pose === "work") return side > 0 ? [shoulder, [x + 17, 58 + dy], [x + 25, 53 + dy + wave(t * 2)]] : [shoulder, [x - 18, 62 + dy], [x - 25, 68 + dy]]
    if (pose === "think" && side < 0) return [shoulder, [x - 18, 66 + dy], [x - 12, 50 + dy + wave(t) * 0.8]]
    if (pose === "idle" && side < 0) return [shoulder, [x - 17, 64 + dy], [x - 13, 49 + dy]]
    if (pose === "success" && side < 0) return [shoulder, [x - 18, 60 + dy], [x - 22, 48 + dy + wave(t * 2) * 2]]
    if (pose === "idle") return [shoulder, [x + 17, 64 + dy], [x + 9, 64 + dy]]
    return [shoulder, [x + side * 15, 65 + dy], [x + side * 17, 74 + dy]]
  }
  const sleeve = (side: number): Shape[] => {
    const points = arm(side)
    const hand = points[2]
    return [
      line(skin, points, 2.9, 2.3, true),
      // Lace glove on the forearm.
      line(boot, [[(points[1][0] + hand[0]) / 2, (points[1][1] + hand[1]) / 2], hand], 2.6, 2.3),
      oval(points[0][0] + side * 1.5, points[0][1] + 1, 5, 4.5, dress, true),
      oval(hand[0], hand[1], 3, 3, skin, true),
    ]
  }

  const laptop: Shape[] = [
    poly("#1d2a42", [[18, 74], [78, 72], [84, 93], [14, 95]], true),
    ...[0, 1, 2, 3].map((row) => line([green, cyan, pink, violet][row]!, [[22, 78 + row * 4], [26 + ((Math.floor(t * 8) + row * 3) % 6) * 4, 78 + row * 4]], 0.9)),
    line(steel, [[8, 96], [90, 95]], 2.4, 2.4, true),
  ]
  const ring = (cx: number, cy: number, r: number): Point[] =>
    Array.from({ length: 25 }, (_, i): Point => [cx + Math.cos((i / 24) * Math.PI * 2) * r, cy + Math.sin((i / 24) * Math.PI * 2) * r])
  const sigil: Shape[] = [
    line(violet, ring(12, 72, 12), 0.9),
    line(violet, ring(12, 72, 9), 0.5),
    line("#d9a6ff", Array.from({ length: 6 }, (_, i): Point => {
      const angle = t * Math.PI * 0.4 + (i * Math.PI * 4) / 5
      return [12 + Math.cos(angle) * 9, 72 + Math.sin(angle) * 9]
    }), 0.6),
  ]
  const bolt = Math.max(0, wave(t))
  const hand = arm(1)[2]
  const tip: Point = [hand[0] + 9, hand[1] - 10]
  const wand: Shape[] = [
    line("#7fd8ff", [[hand[0] - 9, hand[1] + 9], tip], 1.3, 1.3, true),
    line(violet, ring(tip[0], tip[1], 4), 1),
    oval(tip[0], tip[1], 2 + bolt, 2 + bolt, "#ffd9ff"),
    ...(bolt > 0.25
      ? [line("#e7b8ff", [tip, [73, 45], [70, 52], [82, 62]], 1.8, 1), line(white, [tip, [73, 45], [70, 52], [82, 62]], 0.6)]
      : []),
    ...bug(86, 68 + (bolt > 0.8 ? wave(t * 6) * 3 : 0), t),
    oval(86, 68, 8, 6, "#8c2f45", true),
    ...[-1, 1].flatMap((side) => [-4, 0, 4].map((o) => line(red, [[86 + side * 7, 68 + o], [86 + side * 13, 68 + o * 2]], 0.9))),
    oval(83, 66, 1.4, 1.4, gold),
    oval(89, 66, 1.4, 1.4, gold),
  ]
  const mug = arm(-1)[2]
  const coffee: Shape[] = [
    poly(white, [[x + 3, 59 + dy], [x + 13, 59 + dy], [x + 12, 70 + dy], [x + 4, 70 + dy]], true),
    oval(x + 8, 63 + dy, 2.5, 2.2, ink),
    line(ink, [[x + 6.5, 67 + dy], [x + 9.5, 67 + dy]], 0.8),
    line(steel, [[x + 7 + wave(t) * 2, 56 + dy], [x + 9 - wave(t) * 2, 51 + dy]], 0.7),
  ]
  const check: Shape[] = [
    line(green, ring(83, 83, 12), 1.8),
    line(green, [[77, 83], [81, 88], [90, 77]], 2.6),
  ]
  const firework = (cx: number, cy: number, color: string, offset: number): Shape[] => {
    const r = 4 + ((t + offset) % 1) * 9
    return Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2
      return line(color, [[cx + Math.cos(angle) * r * 0.45, cy + Math.sin(angle) * r * 0.45], [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]], 0.8)
    })
  }
  const tag = (cx: number, cy: number): Shape[] => [
    poly("#5c1f2c", [[cx - 11, cy - 6], [cx + 11, cy - 6], [cx + 11, cy + 5], [cx - 2, cy + 5], [cx - 6, cy + 10], [cx - 6, cy + 5], [cx - 11, cy + 5]], true),
    line(red, [[cx - 7, cy - 2], [cx + 7, cy - 2]], 1.1),
    line(red, [[cx - 7, cy + 2], [cx + 3, cy + 2]], 1.1),
  ]
  const fingers = arm(-1)[2]

  return [
    ...(pose === "idle" ? laptop : []),
    ...(pose === "think" ? sigil : []),
    ...(pose === "success" ? [...firework(12, 20, cyan, 0), ...firework(86, 42, pink, 0.5), ...check] : []),
    oval(x, 30 + dy, 23, 22, hair, true),
    ...twin(-1),
    ...twin(1),
    ...legs,
    // Corset dress with a two-tier ruffled skirt.
    poly(dress, [[x - 8, 50 + dy], [x + 8, 50 + dy], [x + 6, 61 + dy], [x + 17, 70 + dy], [x - 17, 70 + dy], [x - 6, 61 + dy]], true),
    ...[-14, -8.5, -3, 3, 8.5, 14].map((o) => oval(x + o, 70 + dy, 3.2, 2.2, frill, true)),
    line(violet, [[x - 12, 64 + dy], [x - 6, 67 + dy], [x, 64 + dy], [x + 6, 67 + dy], [x + 12, 64 + dy]], 0.7),
    ...[54, 58].flatMap((y) => [line(violet, [[x - 3, y + dy], [x + 3, y + 4 + dy]], 0.6), line(violet, [[x + 3, y + dy], [x - 3, y + 4 + dy]], 0.6)]),
    line(skin, [[x, 45 + dy], [x, 51 + dy]], 3.4),
    line(ink, [[x - 4, 49 + dy], [x, 50 + dy], [x + 4, 49 + dy]], 1.1),
    oval(x, 52 + dy, 1.5, 1.9, violet),
    // Face with a soft pointed chin.
    poly(skin, [[x - 17, 24 + dy], [x + 17, 24 + dy], [x + 17, 34 + dy], [x + 11, 43 + dy], [x, 48 + dy], [x - 11, 43 + dy], [x - 17, 34 + dy]], true),
    poly(hair, [[x - 21, 36 + dy], [x - 20, 17 + dy], [x - 9, 8 + dy], [x + 9, 8 + dy], [x + 20, 17 + dy], [x + 21, 36 + dy], [x + 16, 25 + dy], [x + 11, 27 + dy], [x + 6, 23 + dy], [x + 1, 28 + dy], [x - 4, 23 + dy], [x - 10, 27 + dy], [x - 16, 25 + dy]], true),
    line("#7a54a8", [[x - 14, 16 + dy], [x - 4, 11 + dy], [x + 9, 13 + dy]], 1.4, 0.6),
    line(hair, [[x - 18, 26 + dy], [x - 19, 40 + dy], [x - 15, 52 + dy]], 2.8, 0.6, true),
    line(hair, [[x + 18, 26 + dy], [x + 19, 40 + dy], [x + 15, 52 + dy]], 2.8, 0.6, true),
    ...animeEye(s, x - 8, 34 + dy, "#8a35e0", "#e08cff", -1),
    ...animeEye(s, x + 8, 34 + dy, pose === "success" ? "#8a35e0" : "#1797c4", "#8ff2ff", 1),
    ...(pose === "work" || pose === "think" ? [line(ink, [[x - 13, 24 + dy], [x - 4, 27 + dy]], 0.9), line(ink, [[x + 13, 24 + dy], [x + 4, 27 + dy]], 0.9)] : []),
    oval(x - 12, 41 + dy, 3, 1.5, "#ff9bb8"),
    oval(x + 12, 41 + dy, 3, 1.5, "#ff9bb8"),
    ...(pose === "idle" ? [line(ink, [[x - 3, 43 + dy], [x, 44.5 + dy], [x + 3.5, 42.5 + dy]], 0.8)] : mouth(s, x, 43 + dy)),
    ...(pose === "success"
      ? [
          // Beanie with a label.
          poly("#2b2440", [[x - 21, 19 + dy], [x - 18, 7 + dy], [x - 6, 1 + dy], [x + 6, 1 + dy], [x + 18, 7 + dy], [x + 21, 19 + dy]], true),
          line(frill, [[x - 20, 18 + dy], [x + 20, 18 + dy]], 2.4, 2.4, true),
          poly(white, [[x + 4, 9 + dy], [x + 14, 9 + dy], [x + 14, 14 + dy], [x + 4, 14 + dy]], true),
        ]
      : []),
    ...sleeve(-1),
    ...sleeve(1),
    ...(pose === "idle" ? [line(skin, [[mug[0], mug[1]], [mug[0] + 3, mug[1] - 4]], 1.4), ...coffee, ...bat(85, 22 + wave(t) * 4, t, cyan)] : []),
    ...(pose === "work" ? wand : []),
    ...(pose === "error" ? [...tag(13, 66), ...tag(86, 58), ...bat(87, 84 + wave(t * 3) * 3, t * 2, gold)] : []),
    ...(pose === "success"
      ? [-2.5, 2.5].map((o) => line(skin, [fingers, [fingers[0] + o, fingers[1] - 8]], 1.4, 1.1, true))
      : []),
  ]
}

const CHARACTERS: Record<Species, (s: Scene) => Shape[]> = { chameleon, octopus, fox, cat, dragon, hex, anime }

export function draw(species: Species, pose: Pose, t: number): Shape[] {
  const s = scene(pose, t)
  return [...CHARACTERS[species](s), ...effects(s)]
}
