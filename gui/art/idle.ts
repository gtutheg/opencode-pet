// What the pet does while nothing is running: a timetable and the props for it.
import type { Point, Shape } from "./shapes.ts"

export const ACTIVITIES = ["read", "drink", "eat", "skate", "nap", "music", "water", "bubbles", "yoyo", "chair"] as const
export type Activity = (typeof ACTIVITIES)[number]

/** Headphones go on only when something really is playing. */
const TIMETABLE = ACTIVITIES.filter((activity) => activity !== "music")

const SLOT = 30_000
/** Each slot starts with a while of just watching. */
const PAUSE = 8_000

/** A fixed, random-looking timetable, so every window shows the same thing. */
export function activityAt(now: number): Activity | undefined {
  if (now % SLOT < PAUSE) return undefined
  const slot = Math.floor(now / SLOT)
  const mixed = Math.imul(slot ^ (slot >>> 7), 0x2c1b3c6d) >>> 0
  return TIMETABLE[(mixed >>> 8) % TIMETABLE.length]
}

const ink = "#141c2c"
const white = "#ffffff"
const wave = (t: number, offset = 0) => Math.sin((t + offset) * Math.PI * 2)
const oval = (x: number, y: number, rx: number, ry: number, color: string, outline = false): Shape => ({
  kind: "ellipse", x, y, rx, ry, color, outline,
})
const poly = (color: string, points: Point[], outline = false): Shape => ({ kind: "poly", points, color, outline })
const line = (color: string, points: Point[], from: number, to = from, outline = false): Shape => ({
  kind: "line", points, from, to, color, outline,
})
const ring = (x: number, y: number, r: number): Point[] =>
  Array.from({ length: 17 }, (_, i): Point => [x + Math.cos((i / 16) * Math.PI * 2) * r, y + Math.sin((i / 16) * Math.PI * 2) * r])

/** Moves a whole drawing. */
export function shift(shapes: Shape[], dx: number, dy: number): Shape[] {
  return shapes.map((shape): Shape =>
    shape.kind === "ellipse"
      ? { ...shape, x: shape.x + dx, y: shape.y + dy }
      : { ...shape, points: shape.points.map((p): Point => [p[0] + dx, p[1] + dy]) },
  )
}

interface Props {
  behind: Shape[]
  front: Shape[]
  /** How the character itself is moved. */
  dx: number
  dy: number
}

export function props(activity: Activity, t: number): Props {
  const none: Props = { behind: [], front: [], dx: 0, dy: 0 }
  // Up to the mouth and back down, once per loop.
  const sip = Math.max(0, wave(t))
  switch (activity) {
    case "read": {
      const turning = t > 0.7 ? (t - 0.7) / 0.3 : 0
      return {
        ...none,
        front: [
          poly("#a23b56", [[24, 72], [50, 77], [76, 72], [76, 93], [50, 98], [24, 93]], true),
          poly("#f7f1e1", [[27, 72], [50, 77], [50, 94], [27, 89]]),
          poly("#f7f1e1", [[50, 77], [73, 72], [73, 89], [50, 94]]),
          ...[79, 83, 87].flatMap((y) => [line("#8c8577", [[31, y - 2], [46, y + 1]], 0.6), line("#8c8577", [[54, y + 1], [69, y - 2]], 0.6)]),
          ...(turning ? [poly(white, [[50, 77], [73 - turning * 46, 70], [73 - turning * 46, 87], [50, 94]], true)] : []),
        ],
      }
    }
    case "drink": {
      const y = 82 - sip * 24
      return {
        ...none,
        front: [
          poly("#dff4ff", [[64, y - 9], [78, y - 9], [76, y + 9], [66, y + 9]], true),
          poly("#4aa8ff", [[65.5, y - 3 + sip * 6], [76.5, y - 3 + sip * 6], [75.5, y + 8], [66.5, y + 8]]),
          line(white, [[68, y - 6], [68.5, y + 4]], 0.7),
        ],
      }
    }
    case "eat": {
      const y = 84 - sip * 24
      const bitten = Math.floor(t * 3)
      return {
        ...none,
        front: [
          poly("#f4b942", [[60, y - 8], [84, y - 8], [72, y + 13]], true),
          line("#b9762a", [[60, y - 8], [84, y - 8]], 2.4, 2.4, true),
          ...[[68, y - 2], [76, y - 3], [72, y + 5]].map(([x, py]) => oval(x!, py!, 2.2, 2.2, "#d9453c")),
          ...Array.from({ length: bitten }, (_, i) => oval(61 + i * 4, y - 7 + i * 4, 3.4, 3.4, "#141c2c")),
        ],
      }
    }
    case "skate": {
      const dx = wave(t) * 10
      const wheel = (x: number) => [oval(x, 98, 3, 3, "#ffd04a", true), oval(x, 98, 1, 1, ink)]
      return {
        dx,
        dy: -4,
        behind: [0, 1, 2].map((i) => line("#5a6a8c", [[50 + dx - Math.sign(wave(t, 0.25)) * (34 + i * 3), 70 + i * 10], [50 + dx - Math.sign(wave(t, 0.25)) * (46 + i * 3), 70 + i * 10]], 0.8)),
        front: [-1, 1].flatMap((side) => {
          const x = 50 + dx + side * 12
          return [poly("#ff6fae", [[x - 8, 90], [x + 8, 90], [x + 9, 95], [x - 9, 95]], true), ...wheel(x - 5), ...wheel(x + 5)]
        }),
      }
    }
    case "nap":
      return {
        ...none,
        dy: 1.5,
        front: [0, 1 / 3, 2 / 3].map((offset) => {
          const rise = (t + offset) % 1
          const [x, y, s] = [70 + rise * 22, 28 - rise * 24, 2 + rise * 4]
          return line("#9fd8ff", [[x - s, y - s], [x + s, y - s], [x - s, y + s], [x + s, y + s]], 0.9)
        }),
      }
    case "music": {
      const beat = Math.abs(wave(t * 2))
      const note = (offset: number, x: number, color: string): Shape[] => {
        const rise = (t + offset) % 1
        const [nx, ny] = [x + wave(rise) * 3, 40 - rise * 32]
        return [oval(nx, ny, 2.6, 2, color), line(color, [[nx + 2.2, ny], [nx + 2.2, ny - 9], [nx + 6, ny - 7]], 0.8)]
      }
      return {
        ...none,
        dy: -beat * 2,
        front: [
          line("#2c3750", [[20, 40], [23, 18], [36, 7], [50, 5], [64, 7], [77, 18], [80, 40]], 2.4, 2.4, true),
          ...[20, 80].flatMap((x) => [oval(x, 42, 6.5, 9 + beat, "#2c3750", true), oval(x, 42, 2.6, 4.5, "#4ee6ff")]),
          ...note(0, 8, "#ff6fae"),
          ...note(0.5, 88, "#4ee6ff"),
        ],
      }
    }
    case "water": {
      const tip = wave(t) * 2
      return {
        ...none,
        front: [
          poly("#c2703d", [[76, 86], [96, 86], [93, 99], [79, 99]], true),
          line("#4be38a", [[86, 86], [86, 72]], 1.6, 1.2, true),
          oval(81, 74, 5, 2.8, "#4be38a", true),
          oval(91, 71, 5, 2.8, "#4be38a", true),
          oval(86, 68, 3.4, 3.4, "#ff6fae", true),
          poly("#6fb6ff", [[56, 56 + tip], [72, 58 + tip], [70, 70 + tip], [56, 68 + tip]], true),
          line("#6fb6ff", [[71, 61 + tip], [82, 56 + tip * 2]], 2.2, 1.6, true),
          ...[0, 0.33, 0.66].map((offset) => {
            const fall = (t * 2 + offset) % 1
            return oval(83 + fall * 3, 58 + fall * 10, 1.1, 1.8, "#9fd8ff")
          }),
        ],
      }
    }
    case "bubbles":
      return {
        ...none,
        front: [
          line("#b46bff", [[66, 72], [72, 60]], 1.4, 1.4, true),
          line("#b46bff", ring(74, 55, 5), 1.2),
          ...[0, 0.25, 0.5, 0.75].map((offset, i) => {
            const rise = (t + offset) % 1
            return line("#9fe8ff", ring(76 + rise * 18 + wave(rise, i / 4) * 4, 55 - rise * 48, 2 + rise * 5), 0.7)
          }),
        ],
      }
    case "yoyo": {
      const y = 62 + Math.abs(wave(t)) * 32
      return {
        ...none,
        front: [
          line(white, [[80, 60], [80, y]], 0.6),
          oval(80, 60, 3.2, 3.2, "#fde6cc", true),
          oval(80, y, 6, 6, "#ff4d5a", true),
          oval(80, y, 2.4, 2.4, "#ffd04a"),
          line(white, [[80, y], [80 + Math.cos(t * 12) * 4, y + Math.sin(t * 12) * 4]], 0.7),
        ],
      }
    }
    case "chair":
      return {
        dx: 0,
        dy: -3,
        behind: [
          poly("#8a5a36", [[18, 40], [82, 40], [82, 52], [18, 52]], true),
          ...[21, 79].map((x) => line("#8a5a36", [[x, 44], [x, 76]], 3, 3, true)),
          poly("#a86f43", [[14, 74], [86, 74], [86, 84], [14, 84]], true),
          ...[19, 81].map((x) => line("#8a5a36", [[x, 82], [x, 99]], 3, 3, true)),
        ],
        front: [],
      }
  }
}

/** Being yanked about: the whole figure swings from the top and jerks, with sweat flying. */
export function struggle(body: Shape[], t: number): Shape[] {
  const angle = wave(t) * 0.2 + wave(t * 3) * 0.07
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const jerk = wave(t * 4) * 2.5
  // Shrunk a little, so the swing stays inside the picture.
  const size = 0.82
  const move = ([x, y]: Point): Point => {
    const [dx, dy] = [(x - 50) * size, (y - 8) * size]
    return [50 + dx * cos - dy * sin + jerk, 10 + dx * sin + dy * cos]
  }
  const swung = body.map((shape): Shape => {
    if (shape.kind === "ellipse") {
      const [x, y] = move([shape.x, shape.y])
      return { ...shape, x, y, rx: shape.rx * size, ry: shape.ry * size }
    }
    const points = shape.points.map(move)
    return shape.kind === "line" ? { ...shape, points, from: shape.from * size, to: shape.to * size } : { ...shape, points }
  })
  const fly = (offset: number) => (t * 2 + offset) % 1
  return [
    ...swung,
    ...[-1, 1].flatMap((side) => {
      const k = fly(side > 0 ? 0 : 0.5)
      return [
        oval(50 + side * (32 + k * 14), 26 - k * 14, 2.2, 3.4, "#7fd0ff", true),
        line("#c9d4e5", [[50 + side * 40, 52], [50 + side * 47, 49]], 1),
        line("#c9d4e5", [[50 + side * 41, 62], [50 + side * 48, 63]], 1),
      ]
    }),
  ]
}
