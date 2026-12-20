// The way home after being dragged: by parachute from above, up a ladder from below.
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
  /** When the pet was let go. */
  at: number
}

/** Closer than this in height, it just walks back. */
const LEVEL = 30
const FALL = 110
const CLIMB = 70
const WALK = 220
/** Time to conjure the ladder. */
export const SUMMON = 700

export function plan(from: Spot, home: Spot, at: number): Trip {
  const way = from.y < home.y - LEVEL ? "parachute" : from.y > home.y + LEVEL ? "ladder" : "walk"
  return { way, from, home, at }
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
  const { from, home, way } = trip
  let elapsed = Math.max(0, now - trip.at)
  const arrived: Step = { ...home, way: "walk", ladder: 0, done: true }
  if (way === "parachute") {
    const total = Math.max(1200, seconds(home.y - from.y, FALL), seconds(home.x - from.x, WALK))
    if (elapsed >= total) return arrived
    const k = elapsed / total
    // A sway that dies out before landing.
    const sway = Math.sin(elapsed / 260) * 18 * (1 - k)
    return { x: mix(from.x, home.x, ease(k)) + sway, y: mix(from.y, home.y, k), way, ladder: 0, done: false }
  }
  if (way === "ladder") {
    if (elapsed < SUMMON) return { ...from, way, ladder: elapsed / SUMMON, done: false }
    elapsed -= SUMMON
    const climb = seconds(from.y - home.y, CLIMB)
    if (elapsed < climb) return { x: from.x, y: mix(from.y, home.y, elapsed / climb), way, ladder: 1, done: false }
    elapsed -= climb
  }
  const walk = seconds(home.x - from.x, WALK)
  if (elapsed >= walk) return arrived
  const k = elapsed / walk
  const y = way === "ladder" ? home.y : mix(from.y, home.y, k)
  return { x: mix(from.x, home.x, k), y, way: "walk", ladder: 0, done: false }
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

/** A ladder as tall as needed, on a `40 × height` canvas; `shown` grows it from the bottom. */
export function ladder(height: number, shown: number): Shape[] {
  const top = height * (1 - Math.min(1, Math.max(0, shown)))
  const rails = [8, 32].map((x) => line("#c2894f", [[x, height - 3], [x, Math.min(height - 4, top + 3)]], 2.4, true))
  const rungs: Shape[] = []
  for (let y = height - 10; y > top + 4; y -= 16) rungs.push(line("#a86f43", [[8, y], [32, y]], 1.8, true))
  const sparkle = shown < 1 ? [[20, top + 6], [4, top + 14], [36, top + 12]] : []
  return [...rails, ...rungs, ...sparkle.map(([x, y]): Shape => ({ kind: "ellipse", x: x!, y: y!, rx: 2.6, ry: 2.6, color: "#ffd04a" }))]
}
