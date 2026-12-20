// The way home after being dragged: by parachute from above; from below, up a ladder
// to the middle of the window first.
import type { Point, Shape } from "./shapes.ts"

export interface Spot {
  x: number
  y: number
}

export type Way = "parachute" | "ladder" | "walk"

export interface Trip {
  way: Way
  from: Spot
  home: Spot
  /** Where the ladder leads. */
  middle: Spot
  /** When the pet was let go. */
  at: number
}

/** Closer than this in height, it just walks back. */
const LEVEL = 30
const FALL = 110
const CLIMB = 160
const WALK = 220
/** Time to conjure the ladder. */
export const SUMMON = 700

export function plan(from: Spot, home: Spot, middle: Spot, at: number): Trip {
  const way = from.y < home.y - LEVEL ? "parachute" : from.y > home.y + LEVEL ? "ladder" : "walk"
  return { way, from, home, middle, at }
}

const seconds = (distance: number, speed: number) => (Math.abs(distance) / speed) * 1000
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const ease = (k: number) => k * k * (3 - 2 * k)

export interface Step extends Spot {
  /** What is showing right now. */
  way: Way
  /** How much of the ladder has appeared, 0 to 1. */
  ladder: number
  done: boolean
}

export function follow(trip: Trip, now: number): Step {
  const { from, home, middle, way } = trip
  let elapsed = Math.max(0, now - trip.at)
  const arrived: Step = { ...home, way: "walk", ladder: 0, done: true }

  const float = (top: Spot): Step => {
    const total = Math.max(1200, seconds(home.y - top.y, FALL), seconds(home.x - top.x, WALK))
    if (elapsed >= total) return arrived
    const k = elapsed / total
    // A sway that dies out before landing.
    const sway = Math.sin(elapsed / 260) * 18 * (1 - k)
    return { x: mix(top.x, home.x, ease(k)) + sway, y: mix(top.y, home.y, k), way: "parachute", ladder: 0, done: false }
  }

  if (way === "parachute") return float(from)
  if (way === "ladder") {
    if (elapsed < SUMMON) return { ...from, way, ladder: elapsed / SUMMON, done: false }
    elapsed -= SUMMON
    const climb = seconds(Math.hypot(middle.x - from.x, middle.y - from.y), CLIMB)
    if (elapsed < climb) {
      const k = elapsed / climb
      return { x: mix(from.x, middle.x, k), y: mix(from.y, middle.y, k), way, ladder: 1, done: false }
    }
    elapsed -= climb
    return float(middle)
  }
  const total = seconds(home.x - from.x, WALK)
  if (elapsed >= total) return arrived
  const k = elapsed / total
  return { x: mix(from.x, home.x, k), y: mix(from.y, home.y, k), way, ladder: 0, done: false }
}

const line = (color: string, points: Point[], from: number, outline = false): Shape => ({
  kind: "line", points, from, to: from, color, outline,
})

/** A canopy and its strings, on a 100×100 canvas. */
export function parachute(): Shape[] {
  const dome: Point[] = Array.from({ length: 13 }, (_, i): Point => {
    const angle = Math.PI + (i / 12) * Math.PI
    return [50 + Math.cos(angle) * 46, 48 + Math.sin(angle) * 42]
  })
  return [
    ...[8, 30, 70, 92].map((x) => line("#d3dbe8", [[x, 48], [50, 96]], 0.7)),
    { kind: "poly", color: "#ff4d5a", points: dome, outline: true },
    { kind: "poly", color: "#ffffff", points: [[34, 48], [39, 18], [50, 6], [61, 18], [66, 48]] },
    line("#b32f3c", [[4, 48], [19, 43], [34, 48], [50, 43], [66, 48], [81, 43], [96, 48]], 1.2),
  ]
}

/** A ladder leaning from `foot` to `top`; `shown` grows it from the foot. */
export function ladder(foot: Spot, top: Spot, shown: number): Shape[] {
  const length = Math.max(1, Math.hypot(top.x - foot.x, top.y - foot.y))
  const [ux, uy] = [(top.x - foot.x) / length, (top.y - foot.y) / length]
  const reach = length * Math.min(1, Math.max(0, shown))
  /** A point so far up the ladder and so far to its side. */
  const at = (up: number, side: number): Point => [foot.x + ux * up - uy * side, foot.y + uy * up + ux * side]
  const rails = [-13, 13].map((side) => line("#c2894f", [at(0, side), at(reach, side)], 2.4, true))
  const rungs: Shape[] = []
  for (let up = 8; up < reach; up += 16) rungs.push(line("#a86f43", [at(up, -13), at(up, 13)], 1.8, true))
  const sparkle = shown < 1 ? [at(reach, 0), at(reach - 8, -18), at(reach - 6, 18)] : []
  return [...rails, ...rungs, ...sparkle.map(([x, y]): Shape => ({ kind: "ellipse", x, y, rx: 2.6, ry: 2.6, color: "#ffd04a" }))]
}
