// The companions, drawn from shapes. `t` runs from 0 to 1 over one animation loop.
import type { Species } from "../../src/core/pet.ts"
import type { Pose } from "../../src/core/pose.ts"
import { drawSheet } from "./bitmap.ts"
import { props, shift, struggle, type Activity } from "./idle.ts"
import { CUSTOM_SHEETS } from "./sheets/index.ts"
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
  /** Eyes shut for a nap. */
  asleep: boolean
  /** Picked up with the mouse. */
  held: boolean
}

function scene(pose: Pose, t: number, asleep: boolean, held: boolean): Scene {
  const dy =
    pose === "success" ? -Math.abs(wave(t)) * 4
    : pose === "work" ? wave(t * 2) * 1.2
    : wave(t) * 1.5
  return { t, pose, dy, dx: pose === "error" ? wave(t * 4) * 1.6 : 0, asleep, held }
}

function eye({ t, pose, asleep, held }: Scene, x: number, y: number, size: number, iris: string, side: number): Shape[] {
  // Screwed shut: > <
  if (held) return [line(ink, [[x + side * size * 0.7, y - size * 0.6], [x - side * size * 0.5, y], [x + side * size * 0.7, y + size * 0.6]], 1.8)]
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
  if (asleep || (pose === "idle" && t > 0.84)) return [line(ink, [[x - size, y], [x + size, y]], 1.6)]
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

function mouth({ pose, t, held }: Scene, x: number, y: number): Shape[] {
  if (held) return [oval(x, y + 1.5, 4, 3.5 + wave(t * 2), "#7a2236", true)]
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

/** A big dark chibi eye with a heavy upper lid and two highlights. */
function chibiEye(s: Scene, x: number, y: number, side: number, iris: string, glow: string): Shape[] {
  if (s.pose === "success" || s.pose === "error" || s.held || s.asleep || (s.pose === "idle" && s.t > 0.84)) {
    return eye(s, x, y, 7, iris, side)
  }
  const lookX = s.pose === "work" ? wave(s.t * 2) * 1.2 : s.pose === "think" ? 1.6 : 0
  const lookY = s.pose === "think" ? -1.4 : s.pose === "work" ? 0.8 : 0
  return [
    oval(x, y, 7.2, 7.6, white),
    oval(x + lookX, y + lookY + 0.4, 5.8, 6.8, iris, true),
    oval(x + lookX, y + lookY + 3.2, 3.6, 2.6, glow),
    oval(x + lookX + 2, y + lookY - 2.4, 2.2, 2.4, white),
    oval(x + lookX - 2.4, y + lookY + 2.6, 1, 1, white),
    line("#1b1420", [[x - side * 6, y - 6.5], [x, y - 8.2], [x + side * 5.5, y - 6.8], [x + side * 8.5, y - 3.5]], 0.7, 1.4),
  ]
}

const anime = (s: Scene) => chibiGirl(s, SCHOOL)
const anna = (s: Scene) => chibiGirl(s, GOTHIC)

/** What the two chibi girls wear; the body and the poses are the same. */
interface Look {
  skin: string
  hair: string
  shine: string
  /** Sweater or bodice, with its hem. */
  top: string
  hem: string
  /** Skirt and hair bow. */
  cloth: string
  pleat: string
  ribbon: string
  stocking: string
  shoe: string
  sole: string
  iris: string
  glow: string
  lips: string
  gothic: boolean
}

const SCHOOL: Look = {
  skin: "#fde6cc", hair: "#2b2a39", shine: "#4a4a60", top: "#d8bf9d", hem: "#bfa27f",
  cloth: "#343c4c", pleat: "#1f2531", ribbon: "#343c4c", stocking: white, shoe: "#6a4a3c", sole: "#3e2a24",
  iris: "#2a2833", glow: "#4a4656", lips: "#3a2430", gothic: false,
}

const GOTHIC: Look = {
  skin: "#fbe9e4", hair: "#32274a", shine: "#8a5cc0", top: "#3f3654", hem: "#e9e4f5",
  cloth: "#4a3b68", pleat: "#2a2140", ribbon: "#a93a68", stocking: "#6d628c", shoe: "#453a5e", sole: "#b46bff",
  iris: "#8d2f6e", glow: "#e06ab0", lips: "#8a2448", gothic: true,
}

/** A chibi girl with long straight hair and blunt bangs. */
function chibiGirl(s: Scene, look: Look): Shape[] {
  const { t, pose, dx } = s
  const dy = s.dy * 0.7
  const x = 50 + dx
  const { skin, hair, shine, top, hem, cloth, ribbon, shoe } = look
  const sway = wave(t, 0.2) * 1.5

  const arm = (side: number): [Point, Point, Point] => {
    const shoulder: Point = [x + side * 8, 62 + dy]
    if (pose === "error") return [shoulder, [x + side * 27, 54 + dy], [x + side * 27, 32 + dy]]
    if (pose === "success") return [shoulder, [x + side * 22, 58 + dy], [x + side * 31, 45 + dy + wave(t * 2, side / 4) * 2]]
    if (pose === "think" && side > 0) return [shoulder, [x + 19, 70 + dy], [x + 9, 57 + dy + wave(t) * 0.8]]
    if (pose === "work") return [shoulder, [x + side * 17, 71 + dy], [x + side * 8, 75 + dy + wave(t * 3, side / 4) * 1.5]]
    // Hands behind her back, like in the drawing she is based on.
    return [shoulder, [x + side * 15, 70 + dy], [x + side * 12, 77 + dy]]
  }
  const sleeve = (side: number): Shape[] => {
    const [shoulder, elbow, hand] = arm(side)
    return [
      line(top, [shoulder, elbow, hand], 4.4, 3.4, true),
      ...(look.gothic ? [oval((elbow[0] + hand[0] * 2) / 3, (elbow[1] + hand[1] * 2) / 3, 3.4, 3.4, hem, true)] : []),
      oval(hand[0], hand[1], 2.8, 2.8, skin, true),
    ]
  }
  const leg = (side: number): Shape[] => [
    line(skin, [[x + side * 5, 79 + dy], [x + side * 5.5, 92]], 2.8, 2.5, true),
    line(look.stocking, [[x + side * 5.5, look.gothic ? 82 + dy : 89], [x + side * 5.5, 93]], 2.7),
    ...(look.gothic ? [85, 89].map((y) => line(white, [[x + side * 5.5 - 2.4, y], [x + side * 5.5 + 2.4, y]], 0.8)) : []),
    oval(x + side * 7, 96, 6, 3, shoe, true),
    line(look.sole, [[x + side * 4, 94.5], [x + side * 10, 94.5]], 0.8),
  ]
  const lock = (side: number): Shape[] => [
    poly(hair, [[x + side * 19, 22 + dy], [x + side * 26, 26 + dy], [x + side * 26, 50 + dy], [x + side * 25 + sway, 66 + dy], [x + side * 27 + sway, 77 + dy], [x + side * 21 + sway, 66 + dy], [x + side * 19.5, 48 + dy]], true),
    line(shine, [[x + side * 23, 38 + dy], [x + side * 22.5 + sway, 60 + dy]], 0.7, 0.3),
  ]
  const bow: Shape[] = [
    ...[-1, 1].map((side) => poly(ribbon, [[x, 61 + dy], [x + side * 8, 57.5 + dy], [x + side * 8.5, 65 + dy]], true)),
    ...[-1, 1].map((side) => line(ribbon, [[x, 62 + dy], [x + side * 4, 71 + dy]], 1.6, 1, true)),
    oval(x, 61.5 + dy, 2.2, 2.2, ribbon, true),
  ]
  // A lace headband with a rose.
  const headdress: Shape[] = [
    line("#1c1626", [[x - 19, 11 + dy], [x - 9, 6.5 + dy], [x, 5.5 + dy], [x + 9, 6.5 + dy], [x + 19, 11 + dy]], 1.6),
    ...[-15, -9, -3, 3, 9, 15].map((o) => oval(x + o, 5.5 + dy + (o * o) / 55, 2.4, 2, hem, true)),
    oval(x + 17, 10 + dy, 4.6, 4.6, ribbon, true),
    oval(x + 17, 10 + dy, 2, 2, "#e0648c"),
  ]
  const laptop: Shape[] = [
    poly("#8f9bb0", [[x - 17, 68 + dy], [x + 17, 68 + dy], [x + 15, 82 + dy], [x - 15, 82 + dy]], true),
    oval(x, 75 + dy, 2.6, 2.6, cyan),
  ]
  const check: Shape[] = [
    oval(86, 82, 11, 11, green, true),
    line(white, [[80, 82], [84.5, 87], [92, 77]], 2.2),
  ]

  return [
    // Long straight hair behind the body.
    poly(hair, [[x - 22, 14 + dy], [x + 22, 14 + dy], [x + 29, 38 + dy], [x + 27, 60 + dy], [x + 31 + sway, 80 + dy], [x + 20, 73 + dy], [x + 18 + sway, 83 + dy], [x + 10, 68 + dy], [x - 10, 68 + dy], [x - 18 + sway, 83 + dy], [x - 20, 73 + dy], [x - 31 + sway, 80 + dy], [x - 27, 60 + dy], [x - 29, 38 + dy]], true),
    ...leg(-1),
    ...leg(1),
    // Pleated skirt under the top.
    poly(cloth, [[x - 11, 72 + dy], [x + 11, 72 + dy], [x + 16, 84 + dy], [x - 16, 84 + dy]], true),
    ...[-9, -3, 3, 9].map((o) => line(look.pleat, [[x + o * 0.75, 76 + dy], [x + o * 1.25, 83 + dy]], 0.7)),
    ...(look.gothic ? [-13, -8, -3, 3, 8, 13].map((o) => oval(x + o, 84 + dy, 3, 2, hem, true)) : []),
    poly(top, [[x - 8, 55 + dy], [x + 8, 55 + dy], [x + 12, 66 + dy], [x + 14, 78 + dy], [x - 14, 78 + dy], [x - 12, 66 + dy]], true),
    line(hem, [[x - 12, 75.5 + dy], [x + 12, 75.5 + dy]], 1),
    ...(look.gothic ? [67, 72].map((y) => line(hem, [[x - 3, y + dy], [x + 3, y + 3 + dy]], 0.6)) : []),
    ...(look.gothic ? [67, 72].map((y) => line(hem, [[x + 3, y + dy], [x - 3, y + 3 + dy]], 0.6)) : []),
    ...(pose === "work" ? [] : [...sleeve(-1), ...sleeve(1)]),
    // Round face with a soft chin.
    oval(x, 34 + dy, 23, 21, skin, true),
    ...chibiEye(s, x - 11, 38 + dy, -1, look.iris, look.glow),
    ...chibiEye(s, x + 11, 38 + dy, 1, look.iris, look.glow),
    oval(x - 17, 47 + dy, 3.4, 1.8, "#f6b9a8"),
    oval(x + 17, 47 + dy, 3.4, 1.8, "#f6b9a8"),
    oval(x, 45.5 + dy, 0.8, 0.8, "#a9775f"),
    // A small frown while watching and working.
    ...((pose === "idle" || pose === "work") && !s.held
      ? [line(look.lips, [[x - 2.6, 51 + dy], [x, 49.6 + dy], [x + 2.6, 51 + dy]], 0.8)]
      : mouth(s, x, 49 + dy)),
    // Blunt bangs and the side locks that frame the face.
    poly(hair, [[x - 25, 34 + dy], [x - 25.5, 22 + dy], [x - 23, 14 + dy], [x - 18, 8 + dy], [x - 11, 4 + dy], [x - 3, 2.2 + dy], [x + 5, 2.2 + dy], [x + 13, 4.5 + dy], [x + 19, 9 + dy], [x + 23.5, 15 + dy], [x + 25.5, 23 + dy], [x + 25, 34 + dy], [x + 19, 28 + dy], [x + 10, 28.5 + dy], [x + 9, 24 + dy], [x + 8, 28.5 + dy], [x - 7, 28.5 + dy], [x - 8, 24 + dy], [x - 9, 28.5 + dy], [x - 19, 28 + dy]], true),
    line(shine, [[x - 17, 13 + dy], [x - 7, 8 + dy], [x + 6, 7.5 + dy]], 1.3, 0.6),
    ...lock(-1),
    ...lock(1),
    ...[-1, 1].map((side) => poly(cloth, [[x - 24, 16 + dy], [x - 24 + side * 7, 11 + dy], [x - 24 + side * 6, 21 + dy]], true)),
    oval(x - 24, 16 + dy, 1.8, 1.8, cloth, true),
    ...(look.gothic ? headdress : []),
    ...bow,
    ...(look.gothic ? [line("#1c1626", [[x - 6, 55 + dy], [x, 56.5 + dy], [x + 6, 55 + dy]], 1.3), oval(x, 57 + dy, 1.4, 1.6, "#ff4d7a")] : []),
    ...(look.gothic && pose === "idle" ? bat(87, 24 + wave(t) * 4, t, pink) : []),
    ...(pose === "work" ? [...laptop, ...sleeve(-1), ...sleeve(1), ...bug(87, 24, t)] : []),
    ...(pose === "success" ? check : []),
  ]
}

const CHARACTERS: Record<string, (s: Scene) => Shape[]> = { chameleon, octopus, fox, cat, dragon, hex, anime, anna }

/** `activity` only shows while nothing is running. */
export function draw(species: Species, pose: Pose, t: number, activity?: Activity, held = false): Shape[] {
  // AI-generated characters arrive as a sheet of pictures rather than shapes.
  const sheet = CUSTOM_SHEETS[species]
  if (sheet) return drawSheet(sheet, pose, t, activity, held)
  // Nothing else is on its mind while it is being carried.
  const doing = pose === "idle" && !held ? activity : undefined
  const s = scene(pose, t, doing === "nap", held)
  if (held) return struggle(CHARACTERS[species](s), t)
  const body = [...CHARACTERS[species](s), ...effects(s)]
  if (!doing) return body
  const { behind, front, dx, dy } = props(doing, t)
  return [...behind, ...shift(body, dx, dy), ...front]
}
