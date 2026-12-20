// Generation speed in tokens per second, from streamed deltas. Pure.

export type SpeedSignal =
  | { type: "delta"; message: string; text: string; reasoning: boolean; at: number }
  /** A finished step, with the provider's token counts. */
  | { type: "done"; message: string; output: number; reasoning: number; at: number }

interface Stream {
  first: number
  last: number
  chars: number
  reasoned: boolean
}

export interface Meter {
  streams: ReadonlyMap<string, Stream>
  /** Exact speed of the last finished step. */
  last?: number
}

/** Rough size of a token, only used until the provider reports the real count. */
const CHARS_PER_TOKEN = 4
/** Shorter streams give meaningless rates. */
const MINIMUM = 300
const STALE = 2_000

export const silent: Meter = { streams: new Map() }

export function measure(meter: Meter, signal: SpeedSignal): Meter {
  const streams = new Map(meter.streams)
  const stream = streams.get(signal.message)

  if (signal.type === "delta") {
    streams.set(signal.message, {
      first: stream?.first ?? signal.at,
      last: signal.at,
      chars: (stream?.chars ?? 0) + signal.text.length,
      reasoned: (stream?.reasoned ?? false) || signal.reasoning,
    })
    return { ...meter, streams }
  }

  if (!stream) return meter
  streams.delete(signal.message)
  // Reasoning that was never streamed took place outside the measured time.
  const tokens = signal.output + (stream.reasoned ? signal.reasoning : 0)
  const elapsed = stream.last - stream.first
  const last = tokens > 0 && elapsed >= MINIMUM ? (tokens * 1000) / elapsed : meter.last
  return { streams, last }
}

/** `~` marks a live estimate; a plain number comes from reported tokens. */
export function speedLabel(meter: Meter, now: number): string {
  const live = [...meter.streams.values()].filter((s) => now - s.last < STALE && s.last - s.first >= MINIMUM).at(-1)
  if (live) return `~${Math.round((live.chars / CHARS_PER_TOKEN / (live.last - live.first)) * 1000)} t/s`
  return meter.last === undefined ? "– t/s" : `${Math.round(meter.last)} t/s`
}

/** One meter per session, so a tab never shows another tab's speed. */
export type Meters = ReadonlyMap<string, Meter>

export function measureSession(meters: Meters, session: string, signal: SpeedSignal): Meters {
  return new Map(meters).set(session, measure(meters.get(session) ?? silent, signal))
}

export const sessionLabel = (meters: Meters, session: string, now: number) => speedLabel(meters.get(session) ?? silent, now)
