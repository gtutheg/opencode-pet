// A tiny vector rasteriser for terminal cells. Shapes live on a 100×100 canvas.

export type Point = readonly [number, number]

export type Shape = { color: string; outline?: boolean } & (
  | { kind: "ellipse"; x: number; y: number; rx: number; ry: number }
  | { kind: "poly"; points: readonly Point[] }
  /** A thick rounded polyline whose radius tapers from `from` to `to`. */
  | { kind: "line"; points: readonly Point[]; from: number; to: number }
)

/** A stretch of terminal cells sharing the same colours. */
export interface Run {
  text: string
  fg?: string
  bg?: string
}

type RGB = [number, number, number]

const OUTLINE: RGB = [20, 28, 44]
const BORDER = 1.7
/** Index bits: top-left 1, top-right 2, bottom-left 4, bottom-right 8. */
const QUADRANTS = [" ", "▘", "▝", "▀", "▖", "▌", "▞", "▛", "▗", "▚", "▐", "▜", "▄", "▙", "▟", "█"]

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const hex = (color: RGB) => "#" + color.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")

function segment(x: number, y: number, a: Point, b: Point): { distance: number; t: number } {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length)) : 0
  return { distance: Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), t }
}

/** Whether the point is inside the shape grown by `grow`. */
function inside(shape: Shape, x: number, y: number, grow: number): boolean {
  if (shape.kind === "ellipse") {
    return ((x - shape.x) / (shape.rx + grow)) ** 2 + ((y - shape.y) / (shape.ry + grow)) ** 2 <= 1
  }
  if (shape.kind === "line") {
    const steps = shape.points.length - 1
    for (let i = 0; i < steps; i++) {
      const { distance, t } = segment(x, y, shape.points[i]!, shape.points[i + 1]!)
      if (distance <= shape.from + ((shape.to - shape.from) * (i + t)) / steps + grow) return true
    }
    return false
  }
  let odd = false
  let near = false
  const { points } = shape
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i]!
    const [bx, by] = points[j]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd
    if (grow > 0 && segment(x, y, points[i]!, points[j]!).distance <= grow) near = true
  }
  return odd || near
}

function bounds(shape: Shape): [number, number, number, number] {
  if (shape.kind === "ellipse") return [shape.x - shape.rx, shape.y - shape.ry, shape.x + shape.rx, shape.y + shape.ry]
  const pad = shape.kind === "line" ? Math.max(shape.from, shape.to) : 0
  const xs = shape.points.map((p) => p[0])
  const ys = shape.points.map((p) => p[1])
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad]
}

/** Paints shapes in order onto a `width`×`height` sample grid, with 2×2 supersampling. */
export function paint(shapes: readonly Shape[], width: number, height: number): (RGB | undefined)[] {
  const [w, h] = [width * 2, height * 2]
  const fine = new Array<RGB | undefined>(w * h)
  for (const shape of shapes) {
    const fill = rgb(shape.color)
    const layers: [number, RGB][] = shape.outline ? [[BORDER, OUTLINE], [0, fill]] : [[0, fill]]
    const [left, top, right, bottom] = bounds(shape)
    for (const [grow, color] of layers) {
      const x0 = Math.max(0, Math.floor(((left - grow) / 100) * w))
      const x1 = Math.min(w - 1, Math.ceil(((right + grow) / 100) * w))
      const y0 = Math.max(0, Math.floor(((top - grow) / 100) * h))
      const y1 = Math.min(h - 1, Math.ceil(((bottom + grow) / 100) * h))
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++)
          if (inside(shape, ((x + 0.5) * 100) / w, ((y + 0.5) * 100) / h, grow)) fine[y * w + x] = color
    }
  }

  return Array.from({ length: width * height }, (_, i) => {
    const x = (i % width) * 2
    const y = Math.floor(i / width) * 2
    const hits = [fine[y * w + x], fine[y * w + x + 1], fine[(y + 1) * w + x], fine[(y + 1) * w + x + 1]].filter(
      (c) => c !== undefined,
    )
    return hits.length < 2 ? undefined : average(hits)
  })
}

const average = (colors: readonly RGB[]) =>
  [0, 1, 2].map((c) => colors.reduce((sum, color) => sum + color[c]!, 0) / colors.length) as RGB
const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** The best two-colour glyph for four samples. */
function cell(samples: (RGB | undefined)[]): Run {
  const solid = samples.filter((s) => s !== undefined)
  if (solid.length === 0) return { text: " ", fg: undefined, bg: undefined }
  const mask = (pick: (s: RGB) => boolean) => samples.reduce((bits, s, i) => (s && pick(s) ? bits | (1 << i) : bits), 0)
  // Transparency takes one of the two colours, so the rest is averaged.
  if (solid.length < 4) return { text: QUADRANTS[mask(() => true)]!, fg: hex(average(solid)), bg: undefined }

  let pair: [RGB, RGB] = [solid[0]!, solid[0]!]
  for (const a of solid) for (const b of solid) if (distance(a, b) > distance(...pair)) pair = [a, b]
  if (distance(...pair) < 24) return { text: "█", fg: hex(average(solid)), bg: undefined }
  const first = (s: RGB) => distance(s, pair[0]) <= distance(s, pair[1])
  return {
    text: QUADRANTS[mask(first)]!,
    fg: hex(average(solid.filter(first))),
    bg: hex(average(solid.filter((s) => !first(s)))),
  }
}

/** Turns shapes into `rows` lines of `cols` terminal cells. */
export function render(shapes: readonly Shape[], cols: number, rows: number): Run[][] {
  const samples = paint(shapes, cols * 2, rows * 2)
  const at = (x: number, y: number) => samples[y * cols * 2 + x]
  return Array.from({ length: rows }, (_, row) => {
    const runs: Run[] = []
    for (let col = 0; col < cols; col++) {
      const [x, y] = [col * 2, row * 2]
      const next = cell([at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)])
      const last = runs.at(-1)
      if (last && last.fg === next.fg && last.bg === next.bg && last.text[0] === next.text) last.text += next.text
      else runs.push(next)
    }
    return runs
  })
}
