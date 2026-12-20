import assert from "node:assert/strict"
import { test } from "node:test"
import { care, cleanName, createPet, levelOf, normalize, reward, SPECIES, tick, xpForLevel } from "../src/core/pet.ts"
import { bar, sprite } from "../src/core/view.ts"

const HOUR = 3_600_000

test("level curve matches its inverse at every boundary", () => {
  for (let level = 2; level <= 60; level++) {
    assert.equal(levelOf(xpForLevel(level)), level)
    assert.equal(levelOf(xpForLevel(level) - 1), level - 1)
  }
})

test("decay is capped at 24 hours and ignores a clock that goes backwards", () => {
  const pet = createPet(0)
  assert.deepEqual(tick(pet, 24 * HOUR).fullness, tick(pet, 1000 * HOUR).fullness)
  assert.equal(tick(createPet(HOUR), 0).fullness, 80)
})

test("a finished turn gives XP and food", () => {
  const pet = reward(createPet(0), "turn", 0)
  assert.equal(pet.xp, 10)
  assert.equal(pet.food, 4)
})

test("feeding needs food and hunger", () => {
  assert.equal(care({ ...createPet(0), food: 0 }, "feed", 0).ok, false)
  assert.equal(care({ ...createPet(0), fullness: 100 }, "feed", 0).ok, false)
  const fed = care({ ...createPet(0), fullness: 50 }, "feed", 0)
  assert.equal(fed.pet.fullness, 75)
  assert.equal(fed.pet.food, 2)
})

test("napping has a cooldown", () => {
  const first = care(createPet(HOUR), "nap", HOUR)
  assert.equal(first.ok, true)
  assert.equal(care(first.pet, "nap", HOUR + 60_000).ok, false)
  assert.equal(care(first.pet, "nap", HOUR + 11 * 60_000).ok, true)
})

test("tired pets cannot play", () => {
  assert.equal(care({ ...createPet(0), energy: 10 }, "play", 0).ok, false)
})

test("normalize repairs bad data and strips escapes from names", () => {
  const pet = normalize({ name: "\u001b[31mBo", species: "shark", xp: -5, food: 999, energy: "x" }, 0)
  assert.equal(pet.name, "[31mBo")
  assert.equal(pet.species, "cat")
  assert.equal(pet.xp, 0)
  assert.equal(pet.food, 20)
  assert.equal(pet.energy, 80)
  assert.equal(cleanName("   "), undefined)
})

test("every species and stage has a narrow sprite without placeholders", () => {
  for (const species of SPECIES) {
    for (const level of [1, 2, 5, 10]) {
      const lines = sprite({ ...createPet(0), species, xp: xpForLevel(level) })
      assert.ok(lines.length > 0)
      for (const line of lines) assert.ok(line.length <= 16 && !line.includes("@"), line)
    }
  }
})

test("bars have a fixed width", () => {
  assert.equal(bar(-1), "░".repeat(10))
  assert.equal(bar(500), "█".repeat(10))
})
