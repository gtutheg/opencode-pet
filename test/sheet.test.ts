import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import sharp from "sharp"
import { CORE_SHEET_STATES, drawSheet, sheetShapes, type PixelSheet } from "../gui/art/bitmap.ts"
import { operations } from "../gui/art/canvas.ts"
import { ACTIVITIES } from "../gui/art/idle.ts"
import { FRAMES } from "../src/core/view.ts"
import { importSheet, writePreview, writeSheet } from "../tools/import-sheet.ts"

const work = await mkdtemp(join(tmpdir(), "pet-sheet-"))
after(() => rm(work, { recursive: true, force: true }))

/** A stand-in for an AI sheet: six distinct flat-colour chibis on a green screen. */
async function makeSheet(): Promise<string> {
  const cells: string[] = []
  const states = [
    { body: "#3344aa", extra: "", arms: "down" },
    { body: "#226688", extra: `<rect x="-25" y="25" width="50" height="30" rx="4" fill="#8fa0b5" stroke="#141c2c" stroke-width="4"/>`, arms: "down" },
    { body: "#554499", extra: `<circle cx="48" cy="-64" r="14" fill="#f8f8ff" stroke="#141c2c" stroke-width="4"/>`, arms: "down" },
    { body: "#884455", extra: `<path d="M-52 -68 L-38 -74 L-48 -55 Z" fill="#ff3344"/>`, arms: "up" },
    { body: "#aa6633", extra: `<path d="M44 -72 L48 -62 L58 -62 L50 -55 L53 -45 L44 -51 L35 -45 L38 -55 L30 -62 L40 -62 Z" fill="#ffd04a" stroke="#141c2c" stroke-width="2"/>`, arms: "up" },
    { body: "#337766", extra: `<circle cx="-16" cy="-24" r="4" fill="#222233"/><circle cx="16" cy="-24" r="4" fill="#222233"/>`, arms: "up" },
  ]
  states.forEach((state, index) => {
    const cx = 100 + (index % 3) * 200
    const cy = 112 + Math.floor(index / 3) * 200
    const armY = state.arms === "up" ? cy - 38 : cy + 28
    cells.push(`<g transform="translate(${cx} ${cy})">
      <ellipse cx="0" cy="-30" rx="42" ry="40" fill="#ffe0c2" stroke="#141c2c" stroke-width="4"/>
      <path d="M-48 -30 C-48 -82 48 -82 48 -30 L42 -8 L34 -38 L-34 -38 L-42 -8 Z" fill="#f2b95c" stroke="#141c2c" stroke-width="4"/>
      <path d="M-44 -26 L-52 5 L-36 -8 Z M44 -26 L52 5 L36 -8 Z" fill="#f58ab0" stroke="#141c2c" stroke-width="3"/>
      <ellipse cx="-16" cy="-28" rx="7" ry="10" fill="#d63384"/><ellipse cx="16" cy="-28" rx="7" ry="10" fill="#d63384"/>
      <path d="M-8 -9 Q0 0 8 -9" fill="none" stroke="#7a2236" stroke-width="3" stroke-linecap="round"/>
      <path d="M-26 34 L26 34 L36 86 L-36 86 Z" fill="${state.body}" stroke="#141c2c" stroke-width="4"/>
      <path d="M-24 36 L-46 ${armY - cy + 20} M24 36 L46 ${armY - cy + 20}" fill="none" stroke="${state.body}" stroke-width="12" stroke-linecap="round"/>
      <circle cx="-42" cy="${armY - cy + 16}" r="9" fill="#ffe0c2" stroke="#141c2c" stroke-width="3"/>
      <circle cx="42" cy="${armY - cy + 16}" r="9" fill="#ffe0c2" stroke="#141c2c" stroke-width="3"/>
      ${state.extra}
    </g>`)
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
    <rect width="600" height="400" fill="#00ff00"/>${cells.join("")}
  </svg>`
  const file = join(work, "generated-sheet.png")
  await sharp(Buffer.from(svg)).png().toFile(file)
  return file
}

const source = await makeSheet()
const imported = await importSheet({ file: source, name: "Test Character", cols: 3, rows: 2, size: 48, colors: 20 })
const { sheet, stats } = imported

test("a generated green-screen sheet is sliced, keyed and turned into pixel shapes", () => {
  assert.equal(sheet.name, "Test Character")
  assert.equal(sheet.cols, 48)
  assert.equal(sheet.rows, 48)
  assert.match(stats.key, /^#00ff0[0-9a-f]$/i)
  assert.ok(sheet.palette.length > 4 && sheet.palette.length <= 20)
  assert.deepEqual(Object.keys(sheet.states), [...CORE_SHEET_STATES])
  for (const state of CORE_SHEET_STATES) {
    const rows = sheet.states[state]!
    assert.equal(rows.length, 48)
    assert.ok(rows.every((row) => row.length === 48))
    const count = stats.states[state]!
    assert.ok(count.opaque > 100, `${state} has artwork`)
    assert.equal(sheetShapes(sheet, state).length, count.runs)
    assert.ok(count.runs < 2048, `${state} stays inside the desktop canvas budget`)
    // Joining runs across rows must reproduce exactly the same pixels.
    const restored: string[][] = Array.from({ length: sheet.rows }, () => new Array<string>(sheet.cols).fill("."))
    const symbolOf = new Map(sheet.palette.map((color, index) => [color, "0123456789abcdefghijklmnopqrstuvwxyz"[index]!]))
    for (const shape of sheetShapes(sheet, state)) {
      assert.equal(shape.kind, "poly")
      if (shape.kind !== "poly") continue
      const xs = shape.points.map(([x]) => Math.round((x * sheet.cols) / 100))
      const ys = shape.points.map(([, y]) => Math.round((y * sheet.rows) / 100))
      const symbol = symbolOf.get(shape.color)
      assert.ok(symbol, `${shape.color} is in the palette`)
      for (let y = Math.min(...ys); y < Math.max(...ys); y++)
        for (let x = Math.min(...xs); x < Math.max(...xs); x++) restored[y]![x] = symbol!
    }
    assert.deepEqual(restored.map((row) => row.join("")), rows, `${state} rectangles match its bitmap`)
    // Green was keyed out: nothing on the character is left bright green.
    const used = new Set(rows.join("").replaceAll(".", ""))
    for (const symbol of used) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(sheet.palette[parseInt(symbol, 36)]!.slice(i, i + 2), 16))
      assert.ok(!(g! > 180 && r! < 100 && b! < 100), `${state} still contains backdrop colour`)
    }
  }
  // Each state is its own drawing, not a copy of another cell.
  const pictures = CORE_SHEET_STATES.map((state) => sheet.states[state]!.join("\n"))
  assert.equal(new Set(pictures).size, CORE_SHEET_STATES.length)
})

test("an imported character animates in every pose and keeps the shared idle props", () => {
  for (const pose of ["idle", "work", "think", "error", "success"] as const) {
    const frames = Array.from({ length: FRAMES }, (_, frame) => JSON.stringify(drawSheet(sheet, pose, frame / FRAMES)))
    assert.ok(new Set(frames).size > 3, `${pose} moves`)
    const shapes = drawSheet(sheet, pose, 0.3)
    assert.ok(shapes.every((shape) => shape.kind === "poly" && shape.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))))
  }
  for (const activity of ACTIVITIES) {
    assert.notDeepEqual(drawSheet(sheet, "idle", 0.3, activity), drawSheet(sheet, "idle", 0.3), activity)
    assert.deepEqual(drawSheet(sheet, "work", 0.3, activity), drawSheet(sheet, "work", 0.3), activity)
  }
  const held = drawSheet(sheet, "idle", 0.3, undefined, true)
  assert.notDeepEqual(held, drawSheet(sheet, "idle", 0.3))
  assert.notDeepEqual(held, drawSheet(sheet, "idle", 0.5, undefined, true))
  assert.deepEqual(drawSheet(sheet, "work", 0.3, "read", true), held)
  const ops = operations([...held, ...ACTIVITIES.flatMap((activity) => drawSheet(sheet, "idle", 0.3, activity))])
  assert.ok(ops.length > 10)
})

test("imported characters are written as modules and added to the generated catalogue", async () => {
  const dir = join(work, "sheets")
  const pathToModule = await writeSheet(sheet, "testchar", dir)
  assert.equal(pathToModule, join(dir, "testchar.ts"))
  const moduleText = await readFile(pathToModule, "utf8")
  assert.match(moduleText, /import type \{ PixelSheet \} from "\.\.\/bitmap\.ts"/)
  assert.match(moduleText, /name: "Test Character"/)
  assert.match(moduleText, /export default sheet/)
  await writeSheet({ ...sheet, name: "Another" }, "another1", dir)
  const indexText = await readFile(join(dir, "index.ts"), "utf8")
  assert.match(indexText, /export const CUSTOM_SPECIES = \["another1", "testchar"\] as const/)
  assert.match(indexText, /another1: s0, testchar: s1/)
  await assert.rejects(() => writeSheet(sheet, "cat", dir), /built-in/)
  await assert.rejects(() => writeSheet(sheet, "Bad-Id", dir), /lowercase/)
})

test("the optional preview is a readable PNG proof of the imported pixels", async () => {
  const preview = join(work, "preview.png")
  await writePreview(sheet, preview)
  const meta = await sharp(preview).metadata()
  assert.equal(meta.format, "png")
  assert.ok(meta.width! > sheet.cols * 4 && meta.height! > sheet.rows * 4)
})

test("generated idle-activity drawings replace procedural props when a sheet has them", () => {
  const full: PixelSheet = {
    ...sheet,
    states: {
      ...sheet.states,
      read: sheet.states.work,
      yoyo: sheet.states.success,
      bubbles: sheet.states.think,
      music: sheet.states.held,
    },
  }
  for (const activity of ["read", "yoyo", "bubbles", "music"] as const) {
    assert.notDeepEqual(drawSheet(full, "idle", 0.3, activity), drawSheet(sheet, "idle", 0.3, activity), activity)
    const frames = Array.from({ length: FRAMES }, (_, frame) => JSON.stringify(drawSheet(full, "idle", frame / FRAMES, activity)))
    assert.ok(new Set(frames).size > 3, `${activity} stays animated`)
  }
  // Sheets without the extra drawings keep the old procedural props.
  assert.deepEqual(drawSheet(full, "idle", 0.3, "drink"), drawSheet(sheet, "idle", 0.3, "drink"))
  assert.deepEqual(drawSheet(full, "work", 0.3, "read"), drawSheet(full, "work", 0.3))
})

test("a blank cell is reported instead of silently importing a missing pose", async () => {
  const blank = join(work, "blank.png")
  await sharp({ create: { width: 300, height: 200, channels: 4, background: "#00ff00" } }).png().toFile(blank)
  await assert.rejects(() => importSheet({ file: blank, cols: 3, rows: 2 }), /No artwork found for "idle"/)
})
