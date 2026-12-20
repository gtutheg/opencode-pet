import { draw } from "../../gui/art/characters.ts"
import { render, type Run } from "../art/raster.ts"
import { moodOf, type Pet, type Species } from "./pet.ts"
import type { Pose } from "./pose.ts"

export type { Run }

/** Frames in one animation loop. */
export const FRAMES = 12

export interface Size {
  cols: number
  rows: number
}

/** The largest picture that suits a terminal of this height, if any. */
export function sizeFor(height: number): Size | undefined {
  if (height >= 50) return { cols: 36, rows: 18 }
  if (height >= 36) return { cols: 28, rows: 14 }
  return undefined
}

const cache = new Map<string, Run[][]>()

/** One animation frame as rows of coloured terminal cells. */
export function sprite(species: Species, pose: Pose, frame: number, { cols, rows }: Size): Run[][] {
  const step = frame % FRAMES
  const key = [species, pose, step, cols, rows].join()
  let cells = cache.get(key)
  if (!cells) cache.set(key, (cells = render(draw(species, pose, step / FRAMES), cols, rows)))
  return cells
}

/** Being throttled is not a fault: waiting fixes it, so it is labelled apart from real errors. */
const RATE_LIMIT = /too many requests|rate.?limit|\b429\b/i

export function caption(pet: Pet, pose: Pose, problem?: string): string {
  if (pose === "work") return "bug hunting…"
  if (pose === "think") return "thinking…"
  if (pose === "error") {
    // Provider messages can be long and multi-line.
    const text = problem?.replace(/[\p{C}\s]+/gu, " ").trim()
    if (!text) return "PANIC!"
    const labelled = `${RATE_LIMIT.test(text) ? "⏳ Rate limit" : "⚠ Error"}: ${text}`
    return labelled.length > 90 ? `${labelled.slice(0, 89)}…` : labelled
  }
  if (pose === "success") return "SUCCESS!"
  const mood = moodOf(pet)
  if (mood === "hungry") return "feed me…"
  if (mood === "tired") return "sleepy…"
  return `watching · ${mood}`
}

export function bar(value: number, width = 10): string {
  const filled = Math.round((Math.min(100, Math.max(0, value)) / 100) * width)
  return "█".repeat(filled) + "░".repeat(width - filled)
}

export function summary(pet: Pet): string[] {
  return [
    `${pet.name} · ${pet.species}`,
    `Mood      ${moodOf(pet)}`,
    `Fullness  ${bar(pet.fullness)} ${Math.round(pet.fullness)}`,
    `Energy    ${bar(pet.energy)} ${Math.round(pet.energy)}`,
    `Happiness ${bar(pet.happiness)} ${Math.round(pet.happiness)}`,
    `Food      ${pet.food}`,
  ]
}

export const card = (pet: Pet) => summary(pet).join("\n")
