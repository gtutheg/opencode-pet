// The pet's saved identity. Pure: no I/O and no clocks.

export const SPECIES = ["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna"] as const
export type Species = (typeof SPECIES)[number]

export interface Pet {
  version: 1
  name: string
  species: Species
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
  return {
    version: 1,
    name: cleanName(raw.name) ?? base.name,
    species: SPECIES.find((s) => s === raw.species) ?? RENAMED[String(raw.species)] ?? base.species,
  }
}

export function cleanName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  // Strip control characters so a name cannot inject terminal escapes.
  const name = [...value.replace(/\p{C}/gu, "").trim()].slice(0, NAME_LIMIT).join("").trim()
  return name || undefined
}
