import assert from "node:assert/strict"
import { test } from "node:test"
import { care, cleanName, createPet, normalize, reward, SPECIES, tick } from "../src/core/pet.ts"
import { HOLD, poseAt, problemAt, rest, step } from "../src/core/pose.ts"
import { measure, silent, speedLabel } from "../src/core/speed.ts"
import { render } from "../src/art/raster.ts"
import { bar, caption, FRAMES, sizeFor, sprite } from "../src/core/view.ts"

const HOUR = 3_600_000

test("decay is capped at 24 hours and ignores a clock that goes backwards", () => {
  const pet = createPet(0)
  assert.deepEqual(tick(pet, 24 * HOUR).fullness, tick(pet, 1000 * HOUR).fullness)
  assert.equal(tick(createPet(HOUR), 0).fullness, 80)
})

test("a finished turn gives food", () => {
  const pet = reward(createPet(0), "turn", 0)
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
  const pet = normalize({ name: "\u001b[31mBo", species: "shark", food: 999, energy: "x" }, 0)
  assert.equal(pet.name, "[31mBo")
  assert.equal(pet.species, "cat")
  assert.equal(normalize({ species: "robot" }, 0).species, "octopus")
  assert.equal(pet.food, 20)
  assert.equal(pet.energy, 80)
  assert.equal(cleanName("   "), undefined)
})

test("every species is animated in every pose and keeps its size", () => {
  const size = sizeFor(40)!
  for (const species of SPECIES) {
    for (const pose of ["idle", "work", "think", "error", "success"] as const) {
      const frames = Array.from({ length: FRAMES }, (_, frame) => sprite(species, pose, frame, size))
      assert.ok(new Set(frames.map((frame) => JSON.stringify(frame))).size > 3, `${species} ${pose}`)
      for (const rows of frames) {
        assert.equal(rows.length, size.rows)
        for (const row of rows) assert.equal([...row.map((run) => run.text).join("")].length, size.cols)
      }
    }
  }
})

test("cells keep transparency and pick quadrant glyphs", () => {
  const left = render([{ kind: "poly", color: "#ff0000", points: [[0, 0], [50, 0], [50, 100], [0, 100]] }], 1, 1)
  assert.deepEqual(left, [[{ text: "▌", fg: "#ff0000", bg: undefined }]])
  assert.equal(sizeFor(20), undefined)
})

test("poses follow the session", () => {
  let activity = step(rest, { type: "busy", session: "a" }, 0)
  assert.equal(poseAt(activity, 0), "think")
  activity = step(activity, { type: "tool", session: "a" }, 0)
  activity = step(activity, { type: "busy", session: "a" }, 0)
  assert.equal(poseAt(activity, 0), "work")
  activity = step(activity, { type: "idle", session: "a" }, 0)
  assert.equal(poseAt(activity, 0), "success")
  assert.equal(poseAt(activity, HOLD.success), "idle")
})

test("an error is not celebrated, and a subagent finishing is not the end", () => {
  let activity = step(rest, { type: "busy", session: "a" }, 0)
  activity = step(activity, { type: "tool", session: "b" }, 0)
  activity = step(activity, { type: "idle", session: "b" }, 0)
  assert.equal(poseAt(activity, 0), "think")
  activity = step(activity, { type: "error", session: "a" }, 0)
  activity = step(activity, { type: "idle", session: "a" }, 1)
  assert.equal(poseAt(activity, 1), "error")
  // A repeated idle event changes nothing.
  assert.equal(step(activity, { type: "idle", session: "a" }, 2), activity)
})

test("bars have a fixed width", () => {
  assert.equal(bar(-1), "░".repeat(10))
  assert.equal(bar(500), "█".repeat(10))
})

test("speed is estimated while streaming and exact afterwards", () => {
  const delta = (at: number) => ({ type: "delta", message: "m", text: "x".repeat(200), reasoning: false, at }) as const
  let meter = measure(measure(silent, delta(0)), delta(1000))
  assert.equal(speedLabel(silent, 0), "– t/s")
  assert.equal(speedLabel(meter, 1000), "~100 t/s")
  meter = measure(meter, { type: "done", message: "m", output: 90, reasoning: 0, at: 1000 })
  assert.equal(speedLabel(meter, 9000), "90 t/s")
  // A step too short to measure keeps the previous figure.
  meter = measure(measure(meter, delta(9000)), { type: "done", message: "m", output: 500, reasoning: 0, at: 9000 })
  assert.equal(speedLabel(meter, 9000), "90 t/s")
})

test("a retry keeps the pet panicked with the message until output returns", () => {
  let activity = step(rest, { type: "retry", session: "a", message: "Too many requests.", until: 60_000 }, 0)
  assert.equal(poseAt(activity, 59_000), "error")
  assert.equal(problemAt(activity, 59_000), "Too many requests.")
  assert.equal(step(activity, { type: "recovered", session: "b" }, 1), activity)
  activity = step(activity, { type: "recovered", session: "a" }, 1)
  assert.equal(poseAt(activity, 1), "think")
  assert.equal(problemAt(activity, 1), undefined)
})

test("a rate limit is labelled apart from other errors", () => {
  const pet = createPet(0)
  assert.equal(caption(pet, "error", "Too many requests."), "⏳ Rate limit: Too many requests.")
  assert.equal(caption(pet, "error", "Invalid API key"), "⚠ Error: Invalid API key")
  assert.ok(caption(pet, "error", "x".repeat(200)).length <= 90)
})
