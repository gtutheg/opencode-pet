// The pet's saved identity. Pure: no I/O and no clocks.
import { CUSTOM_SPECIES } from "../../gui/art/sheets/index.ts"

/** Drawn from vector shapes in gui/art/characters.ts. */
export const BUILTIN_SPECIES = ["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna"] as const
/** Built-in characters plus every sheet imported with tools/import-sheet.ts. */
export const SPECIES = [...BUILTIN_SPECIES, ...CUSTOM_SPECIES] as const
export type Species = (typeof SPECIES)[number]

export interface Pet {
  version: 1
  name: string
  species: Species
  /** Where the floating pet and the speed label were moved to, if they were. */
  place?: Place
  speedPlace?: Place
  /** Labels switched off by command. */
  hideSong?: boolean
  hideSpeed?: boolean
  /** Shown in its own window on top of everything instead of inside the app. */
  overlay?: boolean
  /** Places in that window mode, measured over all monitors. */
  windowPlace?: Place
  windowSpeedPlace?: Place
  /** Toolbar choice: do not keep the separate window above other windows. */
  overlayUnpinned?: boolean
  /** Toolbar choice: show the separate window only while OpenCode is focused. */
  overlayFocusOnly?: boolean
}

/** Measured from the left and bottom edges, so it holds when the window resizes. */
export interface Place {
  x: number
  bottom: number
}

export const NAME_LIMIT = 16

/** Species names saved by 0.1. */
const RENAMED: Record<string, Species> = { robot: "octopus" }

export function createPet(): Pet {
  return { version: 1, name: "Pixel", species: "cat" }
}

/** Turns untrusted JSON into a valid pet, field by field. Unknown fields are dropped. */
export function normalize(input: unknown): Pet {
  const base = createPet()
  if (typeof input !== "object" || input === null) return base
  const raw = input as Record<string, unknown>
  const [place, speedPlace] = [cleanPlace(raw.place), cleanPlace(raw.speedPlace)]
  const [windowPlace, windowSpeedPlace] = [cleanPlace(raw.windowPlace), cleanPlace(raw.windowSpeedPlace)]
  return {
    version: 1,
    name: cleanName(raw.name) ?? base.name,
    species: SPECIES.find((s) => s === raw.species) ?? RENAMED[String(raw.species)] ?? base.species,
    ...(place && { place }),
    ...(speedPlace && { speedPlace }),
    ...(raw.hideSong === true && { hideSong: true }),
    ...(raw.hideSpeed === true && { hideSpeed: true }),
    ...(raw.overlay === true && { overlay: true }),
    ...(windowPlace && { windowPlace }),
    ...(windowSpeedPlace && { windowSpeedPlace }),
    ...(raw.overlayUnpinned === true && { overlayUnpinned: true }),
    ...(raw.overlayFocusOnly === true && { overlayFocusOnly: true }),
  }
}

export function cleanPlace(value: unknown): Place | undefined {
  const { x, bottom } = (value ?? {}) as { x?: unknown; bottom?: unknown }
  const sane = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0
  return sane(x) && sane(bottom) ? { x: Math.round(x), bottom: Math.round(bottom) } : undefined
}

export function cleanName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  // Strip control characters so a name cannot inject terminal escapes.
  const name = [...value.replace(/\p{C}/gu, "").trim()].slice(0, NAME_LIMIT).join("").trim()
  return name || undefined
}
