// Pure game rules: no I/O, no clocks. Every function takes `now` (ms epoch).

export const SPECIES = ["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna"] as const
export type Species = (typeof SPECIES)[number]
export type Stage = "hatchling" | "baby" | "adult" | "elder"
export type Mood = "happy" | "content" | "hungry" | "tired" | "sad"
export type Activity = "tool" | "edit" | "turn" | "error"
export type Care = "feed" | "play" | "nap"

export interface Pet {
  version: 1
  name: string
  species: Species
  xp: number
  food: number
  fullness: number
  energy: number
  happiness: number
  lastNapAt: number
  updatedAt: number
}

export const NAME_LIMIT = 16
export const FOOD_LIMIT = 20
export const NAP_COOLDOWN = 10 * 60_000
const HOUR = 3_600_000
const OFFLINE_CAP = 24 * HOUR
/** Change per hour of wall-clock time. */
const DRIFT = { fullness: -4, happiness: -2, energy: 6 }

/** Species names saved by 0.1. */
const RENAMED: Record<string, Species> = { robot: "octopus" }

const clamp = (value: number, max = 100) => Math.min(max, Math.max(0, value))

export function createPet(now: number): Pet {
  return {
    version: 1,
    name: "Pixel",
    species: "cat",
    xp: 0,
    food: 3,
    fullness: 80,
    energy: 80,
    happiness: 80,
    lastNapAt: 0,
    updatedAt: now,
  }
}

/** Turns untrusted JSON into a valid pet, field by field. */
export function normalize(input: unknown, now: number): Pet {
  const base = createPet(now)
  if (typeof input !== "object" || input === null) return base
  const raw = input as Record<string, unknown>
  const num = (key: keyof Pet, fallback: number, max = Number.MAX_SAFE_INTEGER) => {
    const value = raw[key]
    return typeof value === "number" && Number.isFinite(value) ? clamp(value, max) : fallback
  }
  return {
    version: 1,
    name: cleanName(raw.name) ?? base.name,
    species: SPECIES.find((s) => s === raw.species) ?? RENAMED[String(raw.species)] ?? base.species,
    xp: num("xp", base.xp),
    food: num("food", base.food, FOOD_LIMIT),
    fullness: num("fullness", base.fullness, 100),
    energy: num("energy", base.energy, 100),
    happiness: num("happiness", base.happiness, 100),
    lastNapAt: num("lastNapAt", base.lastNapAt),
    updatedAt: num("updatedAt", base.updatedAt),
  }
}

export function cleanName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  // Strip control characters so a name cannot inject terminal escapes.
  const name = [...value.replace(/\p{C}/gu, "").trim()].slice(0, NAME_LIMIT).join("").trim()
  return name || undefined
}

/** Applies the passage of time. */
export function tick(pet: Pet, now: number): Pet {
  const hours = Math.min(Math.max(0, now - pet.updatedAt), OFFLINE_CAP) / HOUR
  return {
    ...pet,
    fullness: clamp(pet.fullness + DRIFT.fullness * hours),
    happiness: clamp(pet.happiness + DRIFT.happiness * hours),
    energy: clamp(pet.energy + DRIFT.energy * hours),
    updatedAt: now,
  }
}

export function reward(pet: Pet, activity: Activity, now: number): Pet {
  const next = tick(pet, now)
  if (activity === "tool") next.xp += 1
  if (activity === "edit") next.xp += 2
  if (activity === "turn") {
    next.xp += 10
    next.food = clamp(next.food + 1, FOOD_LIMIT)
  }
  if (activity === "error") next.happiness = clamp(next.happiness - 5)
  return next
}

export function care(pet: Pet, action: Care, now: number): { pet: Pet; ok: boolean; message: string } {
  const next = tick(pet, now)
  const fail = (message: string) => ({ pet: next, ok: false, message })
  const done = (message: string) => ({ pet: next, ok: true, message })

  if (action === "feed") {
    if (next.food < 1) return fail("No food left. Finish a task to earn some.")
    if (next.fullness >= 95) return fail(`${next.name} is already full.`)
    next.food -= 1
    next.fullness = clamp(next.fullness + 25)
    return done(`${next.name} enjoyed the snack.`)
  }
  if (action === "play") {
    if (next.energy < 15) return fail(`${next.name} is too tired to play.`)
    next.energy = clamp(next.energy - 15)
    next.happiness = clamp(next.happiness + 20)
    return done(`${next.name} had fun!`)
  }
  const wait = next.lastNapAt + NAP_COOLDOWN - now
  if (wait > 0) return fail(`${next.name} is not sleepy yet (${Math.ceil(wait / 60_000)} min).`)
  next.lastNapAt = now
  next.energy = clamp(next.energy + 40)
  return done(`${next.name} took a nap.`)
}

export const xpForLevel = (level: number) => 25 * level * (level - 1)

export function levelOf(xp: number): number {
  return Math.floor((1 + Math.sqrt(1 + (4 * Math.max(0, xp)) / 25)) / 2)
}

export function stageOf(level: number): Stage {
  if (level < 2) return "hatchling"
  if (level < 5) return "baby"
  if (level < 10) return "adult"
  return "elder"
}

export function moodOf(pet: Pet): Mood {
  if (pet.fullness < 30) return "hungry"
  if (pet.energy < 25) return "tired"
  if (pet.happiness < 35) return "sad"
  if (pet.happiness >= 70 && pet.fullness >= 60) return "happy"
  return "content"
}
