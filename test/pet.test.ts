import assert from "node:assert/strict"
import { test } from "node:test"
import { cleanName, normalize, SPECIES } from "../src/core/pet.ts"
import { HOLD, poseAt, problemAt, rest, step } from "../src/core/pose.ts"
import { measure, silent, speedLabel } from "../src/core/speed.ts"
import { render } from "../src/art/raster.ts"
import { caption, FRAMES, sizeFor, sprite } from "../src/core/view.ts"

test("normalize repairs bad data, drops old fields and strips escapes from names", () => {
  const pet = normalize({ name: "\u001b[31mBo", species: "shark", food: 9, xp: 40 })
  assert.deepEqual(pet, { version: 1, name: "[31mBo", species: "cat" })
  assert.equal(normalize({ species: "robot" }).species, "octopus")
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
  assert.equal(caption("error", "Too many requests."), "⏳ Rate limit: Too many requests.")
  assert.equal(caption("error", "Invalid API key"), "⚠ Error: Invalid API key")
  assert.ok(caption("error", "x".repeat(200)).length <= 90)
})
