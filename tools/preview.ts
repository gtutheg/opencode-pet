// Renders the terminal cells to a PNG, to check the drawings without a terminal.
//
//   node tools/preview.ts out.png [pose ...]     all characters, chosen poses
//   node tools/preview.ts out.png --frames fox work
//   node tools/preview.ts out.png --animate      animated PNG, all poses in turn
import { writeFileSync } from "node:fs"
import { crc32, deflateSync } from "node:zlib"
import { FRAMES, sprite } from "../src/core/view.ts"
import { SPECIES, type Species } from "../src/core/pet.ts"
import type { Pose } from "../src/core/pose.ts"

const [out = "preview.png", ...args] = process.argv.slice(2)
const size = { cols: 36, rows: 18 }
const [cw, ch] = [8, 16]
const tile = { w: (size.cols + 2) * cw, h: (size.rows + 1) * ch }
const POSES: Pose[] = ["idle", "work", "think", "error", "success"]
const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█"
const FRAME_MS = 150

type Grid = [Species, Pose, number][][]

/** Paints one grid of characters into an RGB buffer. */
function paint(grid: Grid) {
  const width = tile.w * grid[0]!.length
  const height = tile.h * grid.length
  const pixels = Buffer.alloc(width * height * 3, 0x12)
  const fill = (x: number, y: number, w: number, h: number, hex: string) => {
    const color = Buffer.from(hex.slice(1), "hex")
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixels.set(color, (j * width + i) * 3)
  }
  grid.forEach((line, row) =>
    line.forEach(([species, pose, frame], column) =>
      sprite(species, pose, frame, size).forEach((runs, y) => {
        let x = 0
        for (const run of runs) {
          for (const glyph of run.text) {
            const bits = QUADRANTS.indexOf(glyph)
            for (let q = 0; q < 4; q++) {
              const color = bits & (1 << q) ? run.fg : run.bg
              const left = column * tile.w + x * cw + (q % 2) * (cw / 2)
              const top = row * tile.h + y * ch + (q > 1 ? ch / 2 : 0)
              if (color) fill(left, top, cw / 2, ch / 2, color)
            }
            x++
          }
        }
      }),
    ),
  )
  // Each scanline starts with a filter byte.
  const raw = Buffer.concat(
    Array.from({ length: height }, (_, y) =>
      Buffer.concat([Buffer.from([0]), pixels.subarray(y * width * 3, (y + 1) * width * 3)]),
    ),
  )
  return { width, height, data: deflateSync(raw, { level: 9 }) }
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data])
  const frame = Buffer.alloc(body.length + 8)
  frame.writeUInt32BE(data.length, 0)
  body.copy(frame, 4)
  frame.writeUInt32BE(crc32(body), body.length + 4)
  return frame
}

const words = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 4)
  values.forEach((value, i) => buffer.writeUInt32BE(value, i * 4))
  return buffer
}

/** A still PNG for one image, an animated one (APNG) for several. */
function png(images: ReturnType<typeof paint>[]) {
  const { width, height } = images[0]!
  const animated = images.length > 1
  const chunks = [
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", Buffer.concat([words(width, height), Buffer.from([8, 2, 0, 0, 0])])),
  ]
  if (animated) chunks.push(chunk("acTL", words(images.length, 0)))
  let sequence = 0
  images.forEach((image, i) => {
    if (animated) {
      // Delay as a fraction of a second, then "keep" disposal and "replace" blending.
      const delay = Buffer.alloc(6)
      delay.writeUInt16BE(FRAME_MS, 0)
      delay.writeUInt16BE(1000, 2)
      chunks.push(chunk("fcTL", Buffer.concat([words(sequence++, width, height, 0, 0), delay])))
    }
    chunks.push(i === 0 ? chunk("IDAT", image.data) : chunk("fdAT", Buffer.concat([words(sequence++), image.data])))
  })
  chunks.push(chunk("IEND", Buffer.alloc(0)))
  return Buffer.concat(chunks)
}

function grids(): Grid[] {
  if (args[0] === "--animate") {
    const rows = [SPECIES.slice(0, 4), SPECIES.slice(4)]
    return POSES.flatMap((pose) =>
      Array.from({ length: FRAMES }, (_, frame) =>
        rows.map((row) => row.map((s): [Species, Pose, number] => [s, pose, frame])),
      ),
    )
  }
  if (args[0] === "--frames") {
    return [[Array.from({ length: FRAMES }, (_, f) => [args[1] as Species, args[2] as Pose, f])]]
  }
  const poses = args.length ? (args as Pose[]) : POSES
  return [SPECIES.map((s) => poses.map((p): [Species, Pose, number] => [s, p, 1]))]
}

writeFileSync(out, png(grids().map(paint)))
