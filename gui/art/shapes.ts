// Vector shapes on a 100×100 canvas, shared by the terminal and desktop renderers.

export type Point = readonly [number, number]

export type Shape = { color: string; outline?: boolean } & (
  | { kind: "ellipse"; x: number; y: number; rx: number; ry: number }
  | { kind: "poly"; points: readonly Point[] }
  /** A thick rounded polyline whose radius tapers from `from` to `to`. */
  | { kind: "line"; points: readonly Point[]; from: number; to: number }
)
