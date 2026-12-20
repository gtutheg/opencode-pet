// Draws the README pictures as SVG, straight from the character shapes.
//
//   node tools/gallery.ts        writes docs/demo.svg and docs/characters.svg
import { writeFileSync } from "node:fs"
import { draw } from "../gui/art/characters.ts"
import type { Point, Shape } from "../gui/art/shapes.ts"
import { SPECIES, type Species } from "../src/core/pet.ts"
import type { Pose } from "../src/core/pose.ts"

const NAMES: Record<Species, string> = {
  chameleon: "Chameleon",
  octopus: "Octopus",
  fox: "Fox",
  cat: "Cat",
  dragon: "Dragon",
  hex: "Hex",
  anime: "Anime",
  anna: "Anna",
}
const POSES: [Pose, string][] = [
  ["idle", "Watching"],
  ["work", "Bug hunting"],
  ["think", "Thinking"],
  ["error", "Panic"],
  ["success", "Success"],
]
const OUTLINE = "#141c2c"
const BORDER = 1.7

const n = (value: number) => Math.round(value * 10) / 10
const list = (points: readonly Point[]) => points.map((p) => `${n(p[0])},${n(p[1])}`).join(" ")

function strokes(points: readonly Point[], from: number, to: number, color: string, grow: number) {
  const steps = points.length - 1
  return points
    .slice(1)
    .map((end, i) => {
      const start = points[i]!
      const width = (from + ((to - from) * (i + 0.5)) / steps + grow) * 2
      return `<path d="M${list([start])}L${list([end])}" stroke="${color}" stroke-width="${n(width)}"/>`
    })
    .join("")
}

function element(shape: Shape) {
  if (shape.kind === "line") {
    const outline = shape.outline ? strokes(shape.points, shape.from, shape.to, OUTLINE, BORDER) : ""
    return outline + strokes(shape.points, shape.from, shape.to, shape.color, 0)
  }
  // The stroke is painted first, so only its outer half shows.
  const outline = shape.outline ? ` stroke="${OUTLINE}" stroke-width="${BORDER * 2}" paint-order="stroke"` : ""
  return shape.kind === "ellipse"
    ? `<ellipse cx="${n(shape.x)}" cy="${n(shape.y)}" rx="${n(shape.rx)}" ry="${n(shape.ry)}" fill="${shape.color}"${outline}/>`
    : `<polygon points="${list(shape.points)}" fill="${shape.color}"${outline}/>`
}

const figure = (species: Species, pose: Pose, t: number, x: number, y: number, size: number) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="-2 -4 104 104">${draw(species, pose, t).map(element).join("")}</svg>`

const label = (text: string, x: number, y: number, size = 15, color = "#c9d4e5") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="middle">${text}</text>`

const card = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#1b2233" stroke="#2c3750"/>`

const page = (width: number, height: number, body: string, style = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
  `fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="Segoe UI, Helvetica, Arial, sans-serif">` +
  `${style}<rect width="${width}" height="${height}" rx="20" fill="#111726"/>${body}</svg>\n`

/** Every character going through every pose, one pose at a time. */
function demo() {
  const [w, h, gap] = [190, 222, 14]
  const perPose = 8
  const frames = POSES.length * perPose
  const seconds = frames * 0.18
  const share = 100 / frames
  // Each frame is visible for its own slice of the loop.
  const style =
    `<style>.f{visibility:hidden;animation:s ${n(seconds)}s step-end infinite}` +
    `@keyframes s{0%{visibility:visible}${share}%{visibility:hidden}}</style>`
  const columns = 4
  const width = columns * w + (columns + 1) * gap
  const rows = Math.ceil(SPECIES.length / columns)
  const spot = (i: number) => {
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, SPECIES.length - row * columns)
    const left = (width - inRow * w - (inRow - 1) * gap) / 2
    return { x: left + (i % columns) * (w + gap), y: gap + row * (h + gap) }
  }
  const cards = SPECIES.map((species, i) => {
    const { x, y } = spot(i)
    return card(x, y, w, h) + label(NAMES[species], x + w / 2, y + h - 14)
  }).join("")
  const animation = Array.from({ length: frames }, (_, f) => {
    const [pose] = POSES[Math.floor(f / perPose)]!
    const t = (f % perPose) / perPose
    const figures = SPECIES.map((species, i) => {
      const { x, y } = spot(i)
      return figure(species, pose, t, x + 5, y + 8, w - 10)
    }).join("")
    return `<g class="f" style="animation-delay:${n(f * 0.18)}s">${figures}</g>`
  }).join("")
  return page(width, rows * (h + gap) + gap, cards + animation, style)
}

/** A still table: one row per character, one column per pose. */
function characters() {
  const [size, gap, left, top] = [132, 8, 100, 40]
  const width = left + POSES.length * (size + gap) + gap
  const height = top + SPECIES.length * (size + gap) + gap
  const heads = POSES.map(([, name], c) => label(name, left + c * (size + gap) + size / 2, 26)).join("")
  const rows = SPECIES.map((species, r) => {
    const y = top + r * (size + gap)
    const cells = POSES.map(([pose], c) => {
      const x = left + c * (size + gap)
      return card(x, y, size, size) + figure(species, pose, 0.3, x + 4, y + 4, size - 8)
    }).join("")
    return label(NAMES[species], left / 2, y + size / 2 + 5) + cells
  }).join("")
  return page(width, height, heads + rows)
}

writeFileSync("docs/demo.svg", demo())
writeFileSync("docs/characters.svg", characters())
