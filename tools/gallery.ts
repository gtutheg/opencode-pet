// Draws the README picture as SVG, straight from the character shapes.
//
//   node tools/gallery.ts        writes docs/characters.svg
import { writeFileSync } from "node:fs"
import { draw } from "../gui/art/characters.ts"
import { CUSTOM_SHEETS } from "../gui/art/sheets/index.ts"
import type { Point, Shape } from "../gui/art/shapes.ts"
import { SPECIES, type Species } from "../src/core/pet.ts"
import type { Pose } from "../src/core/pose.ts"

const NAMES: Record<string, string> = {
  chameleon: "Chameleon",
  octopus: "Octopus",
  fox: "Fox",
  cat: "Cat",
  dragon: "Dragon",
  hex: "Hex",
  anime: "Anime",
  anna: "Anna",
}
const nameOf = (species: Species) => NAMES[species] ?? CUSTOM_SHEETS[species]?.name ?? species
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

const page = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
  `fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="Segoe UI, Helvetica, Arial, sans-serif">` +
  `<rect width="${width}" height="${height}" rx="20" fill="#111726"/>${body}</svg>\n`

/** Every character at rest, four to a row. */
function characters() {
  const [w, h, gap, columns] = [190, 222, 14, 4]
  const width = columns * w + (columns + 1) * gap
  const rows = Math.ceil(SPECIES.length / columns)
  const cards = SPECIES.map((species, i) => {
    const x = gap + (i % columns) * (w + gap)
    const y = gap + Math.floor(i / columns) * (h + gap)
    return card(x, y, w, h) + figure(species, "idle", 0.3, x + 5, y + 8, w - 10) + label(nameOf(species), x + w / 2, y + h - 14)
  }).join("")
  return page(width, rows * (h + gap) + gap, cards)
}

writeFileSync("docs/characters.svg", characters())
