import assert from "node:assert/strict"
import { test } from "node:test"
import { createStage, LABEL, PET, TOOL, type View } from "../src/overlay-stage.ts"
import { script } from "../src/overlay.ts"

const screen = { all: { x: 0, y: 0, w: 3840, h: 1080 }, work: { x: 0, y: 0, w: 1920, h: 1040 } }
const view: View = { name: "Pixel", species: "cat", pose: "idle", caption: "watching", speeds: {}, speed: "84 t/s" }

function setup() {
  const saved: [string, object][] = []
  const stage = createStage((target, place) => saved.push([target, place]))
  stage.resize(screen)
  const home = stage.frame(view, 0)!.pet
  const drag = (target: "pet" | "speed", x: number, y: number, alt: boolean, at = 0) => {
    stage.pointer({ type: "down", target, x: 0, y: 0, alt }, at)
    stage.pointer({ type: "move", x, y }, at)
    stage.pointer({ type: "up" }, at)
  }
  return { stage, saved, home, drag }
}

test("the window pet comes home by parachute or ladder", () => {
  const { stage, home, drag, saved } = setup()
  assert.deepEqual([home.w, home.h], [PET, PET])

  drag("pet", 500, -600, false)
  assert.ok(stage.travelling(), "more frames while it moves")
  const falling = stage.frame(view, 100)!.pet
  assert.ok(falling.h > PET, "room for the parachute")
  assert.deepEqual(stage.frame(view, 60_000)!.pet, { ...stage.frame(view, 60_000)!.pet, x: home.x, y: home.y, w: PET })

  drag("pet", 500, 100, false, 60_000)
  assert.ok(stage.frame(view, 61_000)!.pet.h > 300, "room for the ladder")
  assert.equal(saved.length, 0)
})

test("Alt + drag moves the window pet and its label for good", () => {
  const { stage, saved, home, drag } = setup()
  drag("speed", 100, -100, false)
  assert.equal(saved.length, 0, "the label needs Alt")

  drag("pet", 2000, -100, true)
  // Kept before the file reports it back, on the second monitor too.
  const moved = stage.frame(view, 10)!.pet
  assert.deepEqual([moved.x, moved.y, moved.h], [home.x + 2000, home.y - 100, PET])
  assert.deepEqual(saved[0], ["pet", { x: moved.x, bottom: 1080 - moved.y - PET }])

  drag("pet", 9000, 9000, true)
  const corner = stage.frame(view, 20)!.pet
  assert.deepEqual([corner.x, corner.y], [3840 - PET, 1080 - PET])

  const before = stage.frame(view, 30)!.label!
  drag("speed", -300, -200, true)
  const after = stage.frame(view, 40)!.label!
  assert.deepEqual([after.x, after.y, after.w], [before.x - 300, before.y - 200, LABEL.w])
})

test("text in the window is data, never markup", () => {
  const { stage } = setup()
  const label = stage.frame({ ...view, song: { title: "{x:Static a}'<Button/>", artist: "" } }, 0)!.label!
  assert.ok(label.xaml.includes("Text='{}♪ {x:Static a}&#39;&#60;Button/&#62;'"))
  assert.equal(stage.frame({ ...view, hideSpeed: true }, 0)!.label, null)
})

test("the window moves itself while dragged, and reports only the drop", () => {
  assert.ok(script.includes("Start-Drag $sender $alt"))
  assert.ok(!script.includes("Add_MouseMove"), "a round trip per mouse move lags seconds behind")
})

test("the window script can travel as one argument", () => {
  assert.ok(!script.includes('"'))
})

test("hovering shows Pin and Only here under the pet, inside the work area", () => {
  const stage = createStage(() => {})
  stage.resize(screen)
  assert.equal(stage.frame(view, 0)!.tools, null)
  const shown = stage.frame(view, 0, true)!
  assert.deepEqual(shown.tools, { x: 40 + PET / 2 - TOOL.w / 2, y: 852 + PET + 4, w: TOOL.w, h: TOOL.h })
  assert.ok(shown.label, "the pill returns when the pointer leaves")
  // Near the bottom edge the toolbar flips above the pet instead of leaving the work area.
  const low = createStage(() => {})
  low.resize({ all: screen.all, work: { x: 0, y: 0, w: 1920, h: 1080 } })
  const nearBottom = low.frame({ ...view, windowPlace: { x: 100, bottom: 0 } }, 0, true)!
  assert.ok(nearBottom.tools!.y < 960, "flipped above the pet")
  assert.ok(nearBottom.tools!.y + nearBottom.tools!.h <= 1080)
  assert.ok(script.includes("type = 'command'"))
  assert.ok(script.includes("type = 'hover'"))
  assert.ok(script.includes("type = 'foreground'"))
  assert.ok(script.includes("'Only here'"))
})

test("a character imported from a generated sheet also appears in the window", () => {
  const stage = createStage(() => {})
  stage.resize(screen)
  const grabbed = stage.frame({ ...view, species: "mochi" }, 0)!.pet
  assert.ok(grabbed.xaml.includes("<Polygon"))
  assert.ok(!grabbed.xaml.includes("NaN") && !grabbed.xaml.includes("undefined"))
  stage.pointer({ type: "down", target: "pet", x: 0, y: 0, alt: false }, 0)
  const carried = stage.frame({ ...view, species: "mochi" }, 300)!.pet
  assert.ok(carried.xaml.includes("<Polygon"))
  assert.ok(!carried.xaml.includes("NaN") && !carried.xaml.includes("undefined"))
})
