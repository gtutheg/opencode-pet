import type { Species } from "../src/core/pet.ts"
import type { Pose } from "../src/core/pose.ts"

/** What the desktop panel needs to draw one frame. */
export interface Snapshot {
  name: string
  species: Species
  level: number
  stage: string
  pose: Pose
  caption: string
  fullness: number
  energy: number
  happiness: number
  food: number
  xp: number
  xpNext: number
  /** Ready-made label such as "42 t/s", by session id. */
  speeds: Record<string, string>
}
