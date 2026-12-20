import { levelOf, moodOf, stageOf, xpForLevel, type Mood, type Pet, type Species, type Stage } from "./pet.ts"

const EYES: Record<Mood, string> = { happy: "^", content: "o", hungry: "O", tired: "-", sad: ";" }

// `@` marks an eye.
const SPRITES: Record<Species, Record<Exclude<Stage, "egg">, string[]>> = {
  cat: {
    baby: [" /\\_/\\", "( @.@ )", ' (")(")'],
    adult: [" /\\_/\\", "( @.@ )", " > ^ <", ' (")_(")~'],
    elder: ["  _www_", " /\\_/\\", "( @w@ )", " />~~<\\", ' (")_(")~~'],
  },
  dragon: {
    baby: ["  __", " (@@)>", " /||\\~"],
    adult: ["    __/\\", " __/ @@\\", "<__  ==/~", "  /_/\\_\\"],
    elder: [" /\\  __/\\", "/  \\/ @@\\", "\\ /\\   ==>", " V  |  |~~>", "   _/  \\_"],
  },
  robot: {
    baby: [" [@_@]", "  d b"],
    adult: ["   |", " [@_@]", "/[___]\\", "  d b"],
    elder: ["  \\|/", " [@=@]", "<[###]>", " _/ \\_"],
  },
}

const EGG = ["   __", "  /  \\", " | .. |", "  \\__/"]

export function sprite(pet: Pet, blink = false): string[] {
  const stage = stageOf(levelOf(pet.xp))
  if (stage === "egg") return EGG
  const eye = blink ? "-" : EYES[moodOf(pet)]
  return SPRITES[pet.species][stage].map((line) => line.replaceAll("@", eye))
}

export function bar(value: number, width = 10): string {
  const filled = Math.round((Math.min(100, Math.max(0, value)) / 100) * width)
  return "█".repeat(filled) + "░".repeat(width - filled)
}

export function summary(pet: Pet): string[] {
  const level = levelOf(pet.xp)
  const into = Math.floor(pet.xp - xpForLevel(level))
  const need = xpForLevel(level + 1) - xpForLevel(level)
  return [
    `${pet.name} · Lv ${level} ${stageOf(level)} ${pet.species}`,
    `Mood      ${moodOf(pet)}`,
    `Fullness  ${bar(pet.fullness)} ${Math.round(pet.fullness)}`,
    `Energy    ${bar(pet.energy)} ${Math.round(pet.energy)}`,
    `Happiness ${bar(pet.happiness)} ${Math.round(pet.happiness)}`,
    `XP        ${into}/${need}`,
    `Food      ${pet.food}`,
  ]
}

export const card = (pet: Pet) => [...sprite(pet), "", ...summary(pet)].join("\n")
