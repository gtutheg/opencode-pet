// Turns one AI-generated character sheet (every state in one image) into an
// opencode-pet character. The sheet is read offline; the plugin never uploads it.
//
//   npm run sheet -- mochi-sheet.png --id mochi --name "Mochi" --cols 4 --rows 4 --order all
//
// Expected image: a grid of equal cells on a flat green-screen background.
// Default grid (3 columns x 2 rows, left to right, top to bottom):
//   idle, work, think, error, success, held
import { mkdir, readdir, writeFile } from "node:fs/promises"
import { basename, dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"
import { BUILTIN_SPECIES } from "../src/core/pet.ts"
import { CORE_SHEET_STATES, countRuns, SHEET_STATES, SYMBOLS, type PixelSheet, type SheetState } from "../gui/art/bitmap.ts"

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, "..")
export const SHEET_DIR = join(REPO, "gui", "art", "sheets")

/** Room for the idle props on top of the character still inside the host's 2048-op canvas. */
export const MAX_RUNS = 1700
const DEFAULT_SIZE = 80
const DEFAULT_COLORS = 32
const OPAQUE = 0.42
const ALPHA_EPS = 0.12
const PADDING = 1

type RGB = [number, number, number]

export interface ImportOptions {
  file: string
  name?: string
  /** Columns and rows of the sheet. Defaults: 3 x 2. */
  cols?: number
  rows?: number
  /** State in each cell, row by row. Defaults to idle, work, think, error, success, held. */
  order?: readonly SheetState[] | string
  /** Logical pixels per side of one state. Default 80. */
  size?: number
  /** Maximum palette size, at most 36. Default 32. */
  colors?: number
  /** Background colour: `auto`, `none` (keep existing transparency) or `#rrggbb`. */
  key?: string
}

export interface ImportStats {
  source: { width: number; height: number }
  size: number
  colors: number
  key: string
  states: Partial<Record<SheetState, { runs: number; opaque: number }>>
  maxRuns: number
  warnings: string[]
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

export function validateId(id: string): void {
  if (!/^[a-z][a-z0-9]{0,23}$/.test(id)) throw new Error(`Character id must be lowercase letters and digits, starting with a letter (got "${id}").`)
  if ((BUILTIN_SPECIES as readonly string[]).includes(id)) throw new Error(`"${id}" is a built-in character; choose another id.`)
}

function parseOrder(order: readonly SheetState[] | string | undefined): SheetState[] {
  let source: readonly string[] | string
  if (Array.isArray(order)) source = order as readonly string[]
  else {
    const preset = order ?? "core"
    source = preset === "core" ? CORE_SHEET_STATES.join(",") : preset === "all" ? SHEET_STATES.join(",") : preset
  }
  const list = (typeof source === "string" ? source.split(",") : [...source]).map((s) => s.trim()).filter(Boolean)
  for (const state of list) if (!(SHEET_STATES as readonly string[]).includes(state)) throw new Error(`Unknown state "${state}". Use: ${SHEET_STATES.join(", ")}.`)
  if (new Set(list).size !== list.length) throw new Error("Each state can only appear once.")
  return list as SheetState[]
}

function parseKey(key: string): RGB | "auto" | "none" {
  if (key === "auto" || key === "none") return key
  const match = /^#?([0-9a-f]{6})$/i.exec(key)
  if (!match) throw new Error(`Background key must be auto, none or a hex colour like #00ff00 (got "${key}").`)
  const n = parseInt(match[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Most common colour along the border: the backdrop of a generated sheet. */
function detectKey(raw: Uint8Array, width: number, height: number): RGB | "transparent" {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  let samples = 0
  let clear = 0
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.012))
  const visit = (x: number, y: number) => {
    const p = (y * width + x) * 4
    samples++
    const alpha = raw[p + 3]!
    if (alpha < 32) {
      clear++
      return
    }
    const [r, g, b] = [raw[p]!, raw[p + 1]!, raw[p + 2]!]
    const bucket = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const hit = buckets.get(bucket) ?? { n: 0, r: 0, g: 0, b: 0 }
    hit.n++
    hit.r += r
    hit.g += g
    hit.b += b
    buckets.set(bucket, hit)
  }
  for (let y = 0; y < height; y++)
    for (let i = 0; i < band; i++) {
      visit(i, y)
      visit(width - 1 - i, y)
    }
  for (let x = band; x < width - band; x++)
    for (let i = 0; i < band; i++) {
      visit(x, i)
      visit(x, height - 1 - i)
    }
  if (clear > samples * 0.5) return "transparent"
  let best = { n: 0, r: 0, g: 0, b: 0 }
  for (const hit of buckets.values()) if (hit.n > best.n) best = hit
  if (!best.n) return [0, 0, 0]
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)]
}

const hex = (color: RGB) => "#" + color.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("")

/**
 * Removes the backdrop and recovers foreground colours. A pure chroma backdrop
 * (green screen) gives a proper soft matte; other flat colours use distance.
 * Result: RGBA floats, colour 0..255 and alpha 0..1, ready to be averaged down.
 */
function keyImage(raw: Uint8Array, width: number, height: number, background: RGB | "none" | "transparent"): Float32Array {
  const pixels = width * height
  const out = new Float32Array(pixels * 4)
  if (background === "none" || background === "transparent") {
    for (let i = 0; i < pixels; i++) {
      const p = i * 4
      out[p] = raw[p]!
      out[p + 1] = raw[p + 1]!
      out[p + 2] = raw[p + 2]!
      out[p + 3] = raw[p + 3]! / 255
    }
    return out
  }
  const [kr, kg, kb] = background
  const channels = [kr, kg, kb]
  const order = [0, 1, 2].sort((a, b) => channels[b]! - channels[a]!)
  const primary = order[0]!
  const others = [order[1]!, order[2]!]
  const strongest = channels[primary]!
  const second = channels[others[0]!]!
  // Only a strongly dominant channel works as a screen; otherwise key by distance.
  const chroma = strongest - second >= 48
  const kd = strongest - Math.max(channels[others[0]!]!, channels[others[1]!]!)
  for (let i = 0; i < pixels; i++) {
    const p = i * 4
    const originalAlpha = raw[p + 3]! / 255
    if (originalAlpha === 0) continue
    const color: RGB = [raw[p]!, raw[p + 1]!, raw[p + 2]!]
    let alpha: number
    if (chroma) {
      const dominance = color[primary]! - Math.max(color[others[0]!]!, color[others[1]!]!)
      alpha = clamp(1 - dominance / kd, 0, 1)
    } else {
      const distance = Math.hypot(color[0] - kr, color[1] - kg, color[2] - kb)
      alpha = clamp((distance - 45) / 85, 0, 1)
    }
    if (alpha <= 0.04) continue
    if (alpha > 0.985) alpha = 1
    // Unmix the backdrop from partly covered edge pixels.
    if (alpha < 1) {
      color[0] = clamp((color[0] - (1 - alpha) * kr) / alpha, 0, 255)
      color[1] = clamp((color[1] - (1 - alpha) * kg) / alpha, 0, 255)
      color[2] = clamp((color[2] - (1 - alpha) * kb) / alpha, 0, 255)
    }
    out[p] = color[0]
    out[p + 1] = color[1]
    out[p + 2] = color[2]
    out[p + 3] = alpha * originalAlpha
  }
  return out
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

function findBox(keyed: Float32Array, width: number, x0: number, y0: number, x1: number, y1: number): Box | undefined {
  let [minX, minY, maxX, maxY] = [x1, y1, x0 - 1, y0 - 1]
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (keyed[(y * width + x) * 4 + 3]! > ALPHA_EPS) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
  return maxX < minX ? undefined : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

function axisWeights(start: number, span: number, count: number): { index: number; weight: number }[][] {
  return Array.from({ length: count }, (_, i) => {
    const from = start + (i * span) / count
    const to = start + ((i + 1) * span) / count
    const weights: { index: number; weight: number }[] = []
    for (let s = Math.floor(from); s < Math.ceil(to); s++) {
      const weight = Math.min(to, s + 1) - Math.max(from, s)
      if (weight > 0) weights.push({ index: s, weight })
    }
    return weights
  })
}

/**
 * Area-averages every trimmed state into a transparent `size` x `size` grid.
 * All states share one scale so poses keep their relative proportions, and
 * stand on the same bottom line. Returns RGBA floats per state.
 */
function resample(keyed: Float32Array, width: number, boxes: Map<SheetState, Box>, size: number): Map<SheetState, Float32Array> {
  let maxW = 1
  let maxH = 1
  for (const box of boxes.values()) {
    maxW = Math.max(maxW, box.w)
    maxH = Math.max(maxH, box.h)
  }
  const available = Math.max(1, size - PADDING * 2)
  const scale = Math.min(available / maxW, available / maxH)
  const frames = new Map<SheetState, Float32Array>()
  for (const [state, box] of boxes) {
    const sw = clamp(Math.round(box.w * scale), 1, available)
    const sh = clamp(Math.round(box.h * scale), 1, available)
    const ox = Math.floor((size - sw) / 2)
    const oy = size - PADDING - sh
    const xs = axisWeights(box.x, box.w, sw)
    const ys = axisWeights(box.y, box.h, sh)
    const frame = new Float32Array(size * size * 4)
    for (let dy = 0; dy < sh; dy++)
      for (let dx = 0; dx < sw; dx++) {
        let sumA = 0
        let sumR = 0
        let sumG = 0
        let sumB = 0
        for (const { index: sy, weight: wy } of ys[dy]!)
          for (const { index: sx, weight: wx } of xs[dx]!) {
            const p = (sy * width + sx) * 4
            const a = keyed[p + 3]! * wx * wy
            if (a <= 0) continue
            sumA += a
            sumR += keyed[p]! * a
            sumG += keyed[p + 1]! * a
            sumB += keyed[p + 2]! * a
          }
        if (sumA <= 0) continue
        const area = (box.w / sw) * (box.h / sh)
        const q = ((oy + dy) * size + ox + dx) * 4
        frame[q] = sumR / sumA
        frame[q + 1] = sumG / sumA
        frame[q + 2] = sumB / sumA
        frame[q + 3] = clamp(sumA / area, 0, 1)
      }
    frames.set(state, frame)
  }
  return frames
}

interface WeightedColor {
  r: number
  g: number
  b: number
  n: number
}

interface ColorBox {
  colors: WeightedColor[]
  weight: number
  range: number
  channel: 0 | 1 | 2
}

const component = (color: WeightedColor, channel: 0 | 1 | 2) => (channel === 0 ? color.r : channel === 1 ? color.g : color.b)

function describe(colors: WeightedColor[]): ColorBox {
  const min: [number, number, number] = [255, 255, 255]
  const max: [number, number, number] = [0, 0, 0]
  let weight = 0
  for (const color of colors) {
    weight += color.n
    const rgb: RGB = [color.r, color.g, color.b]
    for (let c = 0; c < 3; c++) {
      if (rgb[c]! < min[c]!) min[c] = rgb[c]!
      if (rgb[c]! > max[c]!) max[c] = rgb[c]!
    }
  }
  const ranges: [number, number, number] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
  const channel = ranges.indexOf(Math.max(...ranges)) as 0 | 1 | 2
  return { colors, weight, range: ranges[channel], channel }
}

function splitBox(box: ColorBox): [ColorBox, ColorBox] | undefined {
  if (box.colors.length < 2 || box.range <= 0) return undefined
  const sorted = [...box.colors].sort((a, b) => component(a, box.channel) - component(b, box.channel))
  let accumulated = 0
  let cut = 1
  for (let i = 0; i < sorted.length - 1; i++) {
    accumulated += sorted[i]!.n
    cut = i + 1
    if (accumulated >= box.weight / 2) break
  }
  return [describe(sorted.slice(0, cut)), describe(sorted.slice(cut))]
}

const centroid = (box: ColorBox): RGB => {
  const sum: RGB = [0, 0, 0]
  for (const color of box.colors) {
    sum[0] += color.r * color.n
    sum[1] += color.g * color.n
    sum[2] += color.b * color.n
  }
  return [Math.round(sum[0] / box.weight), Math.round(sum[1] / box.weight), Math.round(sum[2] / box.weight)]
}

/** Median-cut palette, polished with a few weighted k-means steps. */
export function makePalette(frames: Float32Array[], limit: number): RGB[] {
  const counts = new Map<number, number>()
  for (const frame of frames)
    for (let p = 0; p < frame.length; p += 4) {
      if (frame[p + 3]! < OPAQUE) continue
      const key = (Math.round(frame[p]!) << 16) | (Math.round(frame[p + 1]!) << 8) | Math.round(frame[p + 2]!)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  const colors: WeightedColor[] = [...counts].map(([key, n]) => ({ r: (key >> 16) & 255, g: (key >> 8) & 255, b: key & 255, n }))
  if (!colors.length) throw new Error("No opaque pixels were found. Check the background key or the sheet layout.")
  if (colors.length <= limit) return colors.map((c): RGB => [c.r, c.g, c.b])

  let boxes: ColorBox[] = [describe(colors)]
  while (boxes.length < limit) {
    let pick = -1
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i]!
      if (box.colors.length < 2 || box.range <= 0) continue
      if (pick < 0 || box.range * Math.sqrt(box.weight) > boxes[pick]!.range * Math.sqrt(boxes[pick]!.weight)) pick = i
    }
    if (pick < 0) break
    const parts = splitBox(boxes[pick]!)
    if (!parts) break
    boxes.splice(pick, 1, ...parts)
  }
  let palette = boxes.map(centroid)
  for (let round = 0; round < 5; round++) {
    const sums = palette.map(() => ({ r: 0, g: 0, b: 0, n: 0 }))
    for (const color of colors) {
      let best = 0
      let bestDistance = Infinity
      for (let i = 0; i < palette.length; i++) {
        const p = palette[i]!
        const distance = (color.r - p[0]) ** 2 + (color.g - p[1]) ** 2 + (color.b - p[2]) ** 2
        if (distance < bestDistance) {
          bestDistance = distance
          best = i
        }
      }
      const target = sums[best]!
      target.r += color.r * color.n
      target.g += color.g * color.n
      target.b += color.b * color.n
      target.n += color.n
    }
    const next = palette.map((old, i): RGB => {
      const sum = sums[i]!
      return sum.n ? [Math.round(sum.r / sum.n), Math.round(sum.g / sum.n), Math.round(sum.b / sum.n)] : old
    })
    if (next.every((color, i) => color.every((v, c) => v === palette[i]![c]))) break
    palette = next
  }
  return palette
}

interface Encoded {
  states: Partial<Record<SheetState, string[]>>
  stats: ImportStats["states"]
  maxRuns: number
}

function encode(frames: Map<SheetState, Float32Array>, size: number, palette: RGB[]): Encoded {
  const nearest = new Map<number, number>()
  const paletteIndex = (r: number, g: number, b: number): number => {
    const key = (r << 16) | (g << 8) | b
    const hit = nearest.get(key)
    if (hit !== undefined) return hit
    let best = 0
    let bestDistance = Infinity
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i]!
      const distance = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = i
      }
    }
    nearest.set(key, best)
    return best
  }
  const states: Encoded["states"] = {}
  const stats: Encoded["stats"] = {}
  let maxRuns = 0
  for (const [state, frame] of frames) {
    const rows: string[] = []
    let opaque = 0
    for (let y = 0; y < size; y++) {
      let row = ""
      for (let x = 0; x < size; x++) {
        const p = (y * size + x) * 4
        if (frame[p + 3]! < OPAQUE) {
          row += "."
          continue
        }
        const index = paletteIndex(Math.round(frame[p]!), Math.round(frame[p + 1]!), Math.round(frame[p + 2]!))
        const symbol = SYMBOLS[index]!
        row += symbol
        opaque++
      }
      rows.push(row)
    }
    if (!opaque) continue
    const runs = countRuns(rows)
    states[state] = rows
    stats[state] = { runs, opaque }
    maxRuns = Math.max(maxRuns, runs)
  }
  return { states, stats, maxRuns }
}

/** Reads an image and builds the character without touching the repository. */
export async function importSheet(options: ImportOptions): Promise<{ sheet: PixelSheet; stats: ImportStats }> {
  const cols = Math.round(options.cols ?? 3)
  const rows = Math.round(options.rows ?? 2)
  if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 1 || rows < 1) throw new Error("Columns and rows must be positive whole numbers.")
  let size = clamp(Math.round(options.size ?? DEFAULT_SIZE), 32, 100)
  let colors = clamp(Math.round(options.colors ?? DEFAULT_COLORS), 4, SYMBOLS.length)
  const order = parseOrder(options.order)
  if (order.length > cols * rows) throw new Error(`The sheet has ${cols * rows} cells, but ${order.length} states were listed.`)
  const wanted = parseKey(options.key ?? "auto")
  const warnings: string[] = []

  const decoded = await sharp(options.file).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (decoded.info.channels !== 4) throw new Error(`Could not read ${options.file} as RGBA pixels.`)
  const { width, height } = decoded.info
  const background = wanted === "auto" ? detectKey(decoded.data, width, height) : wanted
  const keyLabel = background === "none" || background === "transparent" ? String(background) : hex(background)
  const keyed = keyImage(decoded.data, width, height, background === "transparent" ? "none" : background)

  const boxes = new Map<SheetState, Box>()
  for (let i = 0; i < order.length; i++) {
    const state = order[i]!
    const column = i % cols
    const row = Math.floor(i / cols)
    const x0 = Math.round((column * width) / cols)
    const x1 = Math.round(((column + 1) * width) / cols)
    const y0 = Math.round((row * height) / rows)
    const y1 = Math.round(((row + 1) * height) / rows)
    const box = findBox(keyed, width, x0, y0, x1, y1)
    if (!box) {
      if (state === "held") {
        warnings.push("The held cell is empty; being carried will use the panic face instead.")
        continue
      }
      throw new Error(`No artwork found for "${state}" in cell ${i + 1} (column ${column + 1}, row ${row + 1}). Check --cols, --rows and --order.`)
    }
    boxes.set(state, box)
  }

  let result: Encoded | undefined
  let frames: Map<SheetState, Float32Array> | undefined
  let palette: RGB[] = []
  let tries = 0
  const original = { size, colors }
  for (;;) {
    frames = resample(keyed, width, boxes, size)
    palette = makePalette([...frames.values()], colors)
    result = encode(frames, size, palette)
    if (result.maxRuns <= MAX_RUNS || tries++ > 24) break
    if (colors > 16) {
      colors = Math.max(16, colors - 8)
      continue
    }
    if (size > 40) {
      size = Math.max(40, size - 8)
      colors = Math.min(original.colors, 24)
      continue
    }
    break
  }
  if (!result || !frames) throw new Error("Could not render the sheet.")
  if (size !== original.size) warnings.push(`Logical size was reduced from ${original.size} to ${size} to fit the desktop canvas budget.`)
  if (colors !== original.colors) warnings.push(`Palette was reduced from ${original.colors} to ${colors} to fit the desktop canvas budget.`)
  if (result.maxRuns > MAX_RUNS) throw new Error(`The busiest state needs ${result.maxRuns} shapes (limit ${MAX_RUNS}). Regenerate with flatter colours and cleaner outlines, or use a smaller --size.`)
  for (const required of ["idle", "work", "think", "error", "success"] as const)
    if (!result.states[required]) throw new Error(`The sheet is missing the "${required}" state.`)

  const sheet: PixelSheet = {
    name: options.name?.trim() || "Custom character",
    cols: size,
    rows: size,
    palette: palette.map(hex),
    states: result.states,
  }
  return {
    sheet,
    stats: { source: { width, height }, size, colors: palette.length, key: keyLabel, states: result.stats, maxRuns: result.maxRuns, warnings },
  }
}

export function formatSheet(sheet: PixelSheet): string {
  const quote = (value: string) => JSON.stringify(value)
  const lines = [
    "// Generated by tools/import-sheet.ts. Do not edit by hand.",
    'import type { PixelSheet } from "../bitmap.ts"',
    "",
    "const sheet: PixelSheet = {",
    `  name: ${quote(sheet.name)},`,
    `  cols: ${sheet.cols},`,
    `  rows: ${sheet.rows},`,
    `  palette: [${sheet.palette.map(quote).join(", ")}],`,
    "  states: {",
  ]
  for (const state of SHEET_STATES) {
    const rows = sheet.states[state]
    if (!rows) continue
    lines.push(`    ${state}: [`)
    for (const row of rows) lines.push(`      ${quote(row)},`)
    lines.push("    ],")
  }
  lines.push("  },", "}", "", "export default sheet", "")
  return lines.join("\n")
}

/** Writes the character module and regenerates the catalogue the app imports. */
export async function writeSheet(sheet: PixelSheet, id: string, outDir = SHEET_DIR): Promise<string> {
  validateId(id)
  await mkdir(outDir, { recursive: true })
  const target = join(outDir, `${id}.ts`)
  await writeFile(target, formatSheet(sheet), "utf8")
  await writeRegistry(outDir)
  return target
}

async function writeRegistry(outDir: string): Promise<void> {
  const ids = (await readdir(outDir))
    .filter((name) => name !== "index.ts" && /^[a-z][a-z0-9]*\.ts$/.test(name))
    .map((name) => basename(name, ".ts"))
    .sort()
  const lines = [
    "// Generated by tools/import-sheet.ts. Do not edit by hand.",
    'import type { PixelSheet } from "../bitmap.ts"',
    ...ids.map((id, i) => `import s${i} from "./${id}.ts"`),
    "",
    `export const CUSTOM_SPECIES = [${ids.map((id) => JSON.stringify(id)).join(", ")}] as const`,
    `export const CUSTOM_SHEETS: Readonly<Record<string, PixelSheet>> = { ${ids.map((id, i) => `${id}: s${i}`).join(", ")} }`,
    "",
  ]
  await writeFile(join(outDir, "index.ts"), lines.join("\n"), "utf8")
}

/** A PNG proof of the imported pixels (not the raw source), enlarged for inspection. */
export async function writePreview(sheet: PixelSheet, file: string): Promise<void> {
  const states = SHEET_STATES.filter((state) => sheet.states[state])
  const columns = states.length > 9 ? 4 : Math.min(3, states.length)
  const rows = Math.ceil(states.length / columns)
  const scale = 4
  const gap = 10
  const cellW = sheet.cols * scale
  const cellH = sheet.rows * scale
  const width = gap + columns * (cellW + gap)
  const height = gap + rows * (cellH + gap)
  const pixels = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4
      const shade = (Math.floor(x / 10) + Math.floor(y / 10)) % 2 ? 30 : 24
      pixels[p] = shade
      pixels[p + 1] = shade + 4
      pixels[p + 2] = shade + 12
      pixels[p + 3] = 255
    }
  states.forEach((state, index) => {
    const lines = sheet.states[state]!
    const ox = gap + (index % columns) * (cellW + gap)
    const oy = gap + Math.floor(index / columns) * (cellH + gap)
    for (let y = 0; y < sheet.rows; y++)
      for (let x = 0; x < sheet.cols; x++) {
        const symbol = lines[y]?.[x] ?? "."
        if (symbol === ".") continue
        const color = sheet.palette[SYMBOLS.indexOf(symbol)]
        if (!color) continue
        const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) {
            const p = ((oy + y * scale + dy) * width + ox + x * scale + dx) * 4
            pixels[p] = rgb[0]!
            pixels[p + 1] = rgb[1]!
            pixels[p + 2] = rgb[2]!
            pixels[p + 3] = 255
          }
      }
  })
  await mkdir(dirname(resolve(file)), { recursive: true })
  await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toFile(file)
}

const USAGE = `Usage:
  npm run sheet -- <image.png> --id <id> [--name "<display name>"] [options]

Options:
  --cols <n>       columns in the sheet (default 3)
  --rows <n>       rows in the sheet (default 2)
  --order <list>   states in each cell, row by row. Presets: core (the default
                   six: idle,work,think,error,success,held) or all (all sixteen,
                   adding read,drink,eat,skate,nap,music,water,bubbles,yoyo,chair)
  --size <n>       logical pixels per side of a state (default ${DEFAULT_SIZE})
  --colors <n>     palette size, 4-${SYMBOLS.length} (default ${DEFAULT_COLORS})
  --key <value>    background key: auto, none, or a hex colour (default auto)
  --preview <png>  also write an enlarged preview of the imported pixels
  --out <dir>      character module directory (default gui/art/sheets)
`

function parseArgs(argv: string[]): Record<string, string> & { file: string } {
  const flags: Record<string, string> = {}
  const positional: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (!arg.startsWith("--")) {
      positional.push(arg)
      continue
    }
    const eq = arg.indexOf("=")
    const name = eq < 0 ? arg.slice(2) : arg.slice(2, eq)
    const value = eq < 0 ? argv[++i] : arg.slice(eq + 1)
    if (value === undefined) throw new Error(`--${name} needs a value.`)
    flags[name] = value
  }
  const file = positional[0]
  if (!file) throw new Error("Give the generated character sheet as an image file.")
  return { ...flags, file }
}

async function main(argv: string[]): Promise<void> {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE)
    return
  }
  const args = parseArgs(argv)
  const id = args.id
  if (!id) throw new Error(`--id is required.\n\n${USAGE}`)
  validateId(id)
  const integer = (name: string): number | undefined => {
    if (args[name] === undefined) return undefined
    const value = Number(args[name])
    if (!Number.isInteger(value)) throw new Error(`--${name} must be a whole number.`)
    return value
  }
  const { sheet, stats } = await importSheet({
    file: args.file,
    name: args.name,
    cols: integer("cols"),
    rows: integer("rows"),
    size: integer("size"),
    colors: integer("colors"),
    order: args.order,
    key: args.key,
  })
  const written = await writeSheet(sheet, id, args.out ? resolve(args.out) : SHEET_DIR)
  if (args.preview) await writePreview(sheet, resolve(args.preview))
  console.log(`Imported ${sheet.name} as "${id}" from ${stats.source.width}x${stats.source.height}.`)
  console.log(`  key ${stats.key}; ${stats.size}x${stats.size} logical pixels; ${stats.colors} colours`)
  for (const state of SHEET_STATES) {
    const count = stats.states[state]
    if (count) console.log(`  ${state.padEnd(7)} ${String(count.runs).padStart(4)} shapes, ${count.opaque} pixels`)
  }
  for (const warning of stats.warnings) console.warn(`Warning: ${warning}`)
  console.log(`Wrote ${relative(REPO, written)} and updated the character catalogue.`)
  if (args.preview) console.log(`Preview: ${resolve(args.preview)}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(`Could not import the sheet: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
