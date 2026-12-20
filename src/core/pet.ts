// The pet's saved identity. Pure: no I/O and no clocks.

export const SPECIES = ["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna"] as const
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
