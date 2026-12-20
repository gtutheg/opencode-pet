import assert from "node:assert/strict"
import { test } from "node:test"
import { cleanName, normalize, SPECIES } from "../src/core/pet.ts"
import { HOLD, poseAt, problemAt, rest, step } from "../src/core/pose.ts"
import { measure, silent, speedLabel } from "../src/core/speed.ts"
import { render } from "../src/art/raster.ts"
import { parseSong } from "../src/music.ts"
import { draw } from "../gui/art/characters.ts"
import { follow, plan } from "../gui/art/flight.ts"
import { ACTIVITIES, activityAt } from "../gui/art/idle.ts"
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

test("saved places are kept only when they make sense", () => {
  assert.deepEqual(normalize({ place: { x: 10.4, bottom: 0 } }).place, { x: 10, bottom: 0 })
  assert.equal(normalize({ place: { x: -1, bottom: 2 } }).place, undefined)
  assert.equal(normalize({ speedPlace: { x: "1", bottom: 2 } }).speedPlace, undefined)
})

test("only a playing song is read from the reader's line", () => {
  assert.deepEqual(parseSong('{"title":"A\\u0007 song","artist":"Someone"}'), { title: "A song", artist: "Someone" })
  assert.equal(parseSong("{}"), undefined)
  assert.equal(parseSong("noise"), undefined)
})

test("idle activities change over time and only show while idle", () => {
  const seen = new Set(Array.from({ length: 200 }, (_, slot) => activityAt(slot * 30_000 + 10_000)))
  // Every activity but the headphones, which wait for real music.
  assert.equal(seen.size, ACTIVITIES.length - 1)
  assert.ok(!seen.has("music"))
  assert.equal(activityAt(30_000), undefined)
  for (const activity of ACTIVITIES) {
    assert.notDeepEqual(draw("cat", "idle", 0.3, activity), draw("cat", "idle", 0.3), activity)
    assert.deepEqual(draw("cat", "work", 0.3, activity), draw("cat", "work", 0.3))
  }
})

test("the way home depends on where the pet was let go", () => {
  const [home, middle] = [{ x: 10, y: 500 }, { x: 450, y: 300 }]
  const way = (y: number) => plan({ x: 300, y }, home, middle, 0).way
  assert.deepEqual([way(100), way(600), way(510)], ["parachute", "ladder", "walk"])

  const trip = plan({ x: 300, y: 600 }, home, middle, 0)
  assert.equal(follow(trip, 100).y, 600)
  assert.ok(follow(trip, 100).ladder < 1)
  const steps = Array.from({ length: 300 }, (_, i) => follow(trip, i * 50))
  // Up the ladder to the middle, then down by parachute.
  const jump = steps.findIndex((step) => step.way === "parachute")
  assert.ok(Math.abs(steps[jump - 1]!.x - middle.x) < 10 && Math.abs(steps[jump - 1]!.y - middle.y) < 10)
  assert.deepEqual(steps.at(-1), { ...home, way: "walk", ladder: 0, done: true })
})

test("a carried pet does nothing but struggle", () => {
  for (const pose of ["idle", "work"] as const) {
    assert.deepEqual(draw("cat", pose, 0.3, "read", true), draw("cat", pose, 0.3, undefined, true))
    assert.notDeepEqual(draw("cat", pose, 0.3, undefined, true), draw("cat", pose, 0.3))
    assert.notDeepEqual(draw("cat", pose, 0.1, undefined, true), draw("cat", pose, 0.4, undefined, true))
  }
})
