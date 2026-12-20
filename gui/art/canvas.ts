// Converts the shared shapes into draw commands for the desktop `ui.canvas`.
import type { Point, Shape } from "./shapes.ts"

const OUTLINE = "#141c2c"
const BORDER = 1.7
const SIDES = 32

export type Op<C> =
  | { kind: "polygon"; points: number[][]; fill: C; stroke?: C; strokeWidth?: number; join?: "round" }
  | { kind: "line"; from: number[]; to: number[]; color: C; width: number; cap: "round" }

const ellipse = (x: number, y: number, rx: number, ry: number) =>
  Array.from({ length: SIDES }, (_, i) => {
    const angle = (i / SIDES) * Math.PI * 2
    return [x + Math.cos(angle) * rx, y + Math.sin(angle) * ry]
  })

function segments<C>(points: readonly Point[], from: number, to: number, color: C, grow: number): Op<C>[] {
  const steps = points.length - 1
  return Array.from({ length: steps }, (_, i): Op<C> => {
    const radius = from + ((to - from) * (i + 0.5)) / steps
    return {
      kind: "line",
      from: [...points[i]!],
      to: [...points[i + 1]!],
      color,
      width: (radius + grow) * 2,
      cap: "round",
    }
  })
}

export function operations<C = string>(shapes: readonly Shape[], color: (hex: string) => C = (hex) => hex as C): Op<C>[] {
  return shapes.flatMap((shape): Op<C>[] => {
    const fill = color(shape.color)
    if (shape.kind === "line") {
      const outline = shape.outline ? segments(shape.points, shape.from, shape.to, color(OUTLINE), BORDER) : []
      return [...outline, ...segments(shape.points, shape.from, shape.to, fill, 0)]
    }
    const points =
      shape.kind === "ellipse" ? ellipse(shape.x, shape.y, shape.rx, shape.ry) : shape.points.map((p) => [...p])
    const body: Op<C> = { kind: "polygon", points, fill }
    if (!shape.outline) return [body]
    // Half of a stroke is hidden under the body, leaving an outline of `BORDER`.
    return [{ ...body, stroke: color(OUTLINE), strokeWidth: BORDER * 2, join: "round" }, body]
  })
}
