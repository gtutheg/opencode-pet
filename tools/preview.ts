// Renders the terminal cells to a PNG, to check the drawings without a terminal.
//
//   node tools/preview.ts out.png [pose ...]     all characters, chosen poses
//   node tools/preview.ts out.png --frames fox work
import { writeFileSync } from "node:fs"
import { crc32, deflateSync } from "node:zlib"
import { FRAMES, sprite } from "../src/core/view.ts"
import { SPECIES, type Species } from "../src/core/pet.ts"
import type { Pose } from "../src/core/pose.ts"

const [out = "preview.png", ...args] = process.argv.slice(2)
const size = { cols: 36, rows: 18 }
const [cw, ch] = [8, 16]

const grid: [Species, Pose, number][][] =
  args[0] === "--frames"
    ? [Array.from({ length: FRAMES }, (_, f) => [args[1] as Species, args[2] as Pose, f])]
    : SPECIES.map((s) => (args.length ? (args as Pose[]) : (["idle", "work", "think", "error", "success"] as Pose[])).map((p) => [s, p, 1]))

const tile = { w: (size.cols + 2) * cw, h: (size.rows + 1) * ch }
const width = tile.w * grid[0]!.length
const height = tile.h * grid.length
const pixels = Buffer.alloc(width * height * 3, 0x12)

const fill = (x: number, y: number, w: number, h: number, hex: string) => {
  const color = Buffer.from(hex.slice(1), "hex")
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixels.set(color, (j * width + i) * 3)
}
const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█"

grid.forEach((line, row) =>
  line.forEach(([species, pose, frame], column) =>
    sprite(species, pose, frame, size).forEach((runs, y) => {
      let x = 0
      for (const run of runs) {
        for (const glyph of run.text) {
          const bits = QUADRANTS.indexOf(glyph)
          for (let q = 0; q < 4; q++) {
            const color = bits & (1 << q) ? run.fg : run.bg
            if (color) fill(column * tile.w + x * cw + (q % 2) * (cw / 2), row * tile.h + y * ch + (q > 1 ? ch / 2 : 0), cw / 2, ch / 2, color)
          }
          x++
        }
      }
    }),
  ),
)

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const frame = Buffer.alloc(body.length + 8)
  frame.writeUInt32BE(data.length, 0)
  body.copy(frame, 4)
  frame.writeUInt32BE(crc32(body), body.length + 4)
  return frame
}
const header = Buffer.alloc(13)
header.writeUInt32BE(width, 0)
header.writeUInt32BE(height, 4)
header.set([8, 2, 0, 0, 0], 8)
const raw = Buffer.concat(
  Array.from({ length: height }, (_, y) => Buffer.concat([Buffer.from([0]), pixels.subarray(y * width * 3, (y + 1) * width * 3)])),
)
writeFileSync(
  out,
  Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]),
)
