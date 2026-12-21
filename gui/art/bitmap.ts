// Characters imported from an AI-generated sprite sheet.
//
// The importer (tools/import-sheet.ts) turns one image with every state into a
// tiny indexed bitmap. Here those pixels become ordinary vector shapes, so an
// imported character works in the desktop app and the terminal alike.
import type { Pose } from "../../src/core/pose.ts"
import { ACTIVITIES, props, shift, struggle, type Activity } from "./idle.ts"
import type { Shape } from "./shapes.ts"

/** The five live poses, plus the surprised face shown while being carried. */
export const CORE_SHEET_STATES = ["idle", "work", "think", "error", "success", "held"] as const
/** Every drawing a sheet may hold: the six core states and the ten idle activities. */
export const SHEET_STATES = [...CORE_SHEET_STATES, ...ACTIVITIES] as const
export type SheetState = (typeof SHEET_STATES)[number]

/** Palette symbols in order; `.` means transparent. */
export const SYMBOLS = "0123456789abcdefghijklmnopqrstuvwxyz"

export interface PixelSheet {
  /** What the picker calls this character. */
  name: string
  /** Width and height of one state, in logical pixels. */
  cols: number
  rows: number
  /** Colours indexed by the symbols `0`-`9`, `a`-`z`. */
  palette: readonly string[]
  /** For each state, one string per row: palette symbols and `.` for clear. */
  states: Partial<Record<SheetState, readonly string[]>>
}

const cache = new WeakMap<PixelSheet, Map<SheetState, Shape[]>>()

/** How many rectangles a state needs after equal runs in neighbouring rows are joined. */
export function countRuns(lines: readonly string[]): number {
  let active = new Set<string>()
  let count = 0
  for (const row of lines) {
    const next = new Set<string>()
    for (let x = 0; x < row.length; ) {
      const symbol = row[x]!
      let end = x + 1
      while (end < row.length && row[end] === symbol) end++
      if (symbol !== ".") {
        const key = `${symbol}:${x}:${end}`
        if (!active.has(key)) count++
        next.add(key)
      }
      x = end
    }
    active = next
  }
  return count
}

/**
 * The pixels of one state as vector rectangles. A run of equal colour becomes
 * one rectangle; when the exact same run appears on the next row it simply
 * grows taller instead of costing another canvas operation.
 */
export function sheetShapes(sheet: PixelSheet, state: SheetState): Shape[] {
  let cached = cache.get(sheet)
  if (!cached) cache.set(sheet, (cached = new Map()))
  const hit = cached.get(state)
  if (hit) return hit

  type Run = { x: number; end: number; y: number; color: string }
  const solid: (Run & { bottom: number })[] = []
  let active = new Map<string, Run>()
  const rows = sheet.states[state] ?? []
  for (let y = 0; y < Math.min(rows.length, sheet.rows); y++) {
    const row = rows[y]!
    const next = new Map<string, Run>()
    let x = 0
    while (x < sheet.cols) {
      const symbol = row[x] ?? "."
      let end = x + 1
      while (end < sheet.cols && (row[end] ?? ".") === symbol) end++
      const color = symbol === "." ? undefined : sheet.palette[SYMBOLS.indexOf(symbol)]
      if (color) {
        const key = `${symbol}:${x}:${end}`
        next.set(key, active.get(key) ?? { x, end, y, color })
      }
      x = end
    }
    for (const [key, run] of active) if (!next.has(key)) solid.push({ ...run, bottom: y })
    active = next
  }
  const bottom = Math.min(rows.length, sheet.rows)
  for (const run of active.values()) solid.push({ ...run, bottom })

  const xUnit = 100 / sheet.cols
  const yUnit = 100 / sheet.rows
  const shapes: Shape[] = solid.map((run): Shape => ({
    kind: "poly",
    color: run.color,
    points: [
      [run.x * xUnit, run.y * yUnit],
      [run.end * xUnit, run.y * yUnit],
      [run.end * xUnit, run.bottom * yUnit],
      [run.x * xUnit, run.bottom * yUnit],
    ],
  }))
  cached.set(state, shapes)
  return shapes
}

const wave = (t: number, offset = 0) => Math.sin((t + offset) * Math.PI * 2)

/** A single still drawing needs a little motion of its own to feel alive. */
function movement(pose: Pose, t: number): { dx: number; dy: number } {
  switch (pose) {
    case "idle":
      return { dx: wave(t) * 0.45, dy: wave(t) * 1.5 }
    case "work":
      return { dx: wave(t) * 0.6, dy: wave(t * 2) * 1.2 }
    case "think":
      return { dx: wave(t) * 0.5, dy: wave(t) * 1.2 }
    case "error":
      return { dx: wave(t * 4) * 1.6, dy: wave(t) * 0.8 }
    case "success":
      return { dx: 0, dy: -Math.abs(wave(t)) * 4 }
  }
}

/** Draws an imported character in a pose. `t` runs from 0 to 1 over one loop. */
export function drawSheet(sheet: PixelSheet, pose: Pose, t: number, activity?: Activity, held = false): Shape[] {
  if (held) {
    // Prefer the dedicated surprised drawing; fall back to the panic face.
    const state: SheetState = sheet.states.held ? "held" : "error"
    return struggle(sheetShapes(sheet, state), t)
  }
  const doing = pose === "idle" ? activity : undefined
  // A generated activity drawing replaces the idle drawing and its procedural props.
  const generated = doing && sheet.states[doing] ? doing : undefined
  const { dx, dy } = movement(pose, t)
  const body = shift(sheetShapes(sheet, generated ?? pose), dx, dy)
  if (!doing || generated) return body
  // Idle props and headphones are shared with the drawn characters.
  const { behind, front, dx: moveX, dy: moveY } = props(doing, t)
  return [...behind, ...shift(body, moveX, moveY), ...front]
}
