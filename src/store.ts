// Persistence shared by the server plugin, the TUI plugin and parallel windows.
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { createPet, normalize, tick, type Pet } from "./core/pet.ts"

const STALE_LOCK = 10_000
const LOCK_TIMEOUT = 15_000

export function statePath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.OPENCODE_PET_STATE) return env.OPENCODE_PET_STATE
  const data = env.XDG_DATA_HOME || join(homedir(), ".local", "share")
  return join(data, "opencode-pet", "pet.json")
}

const code = (error: unknown) => (error as NodeJS.ErrnoException).code
/** Windows briefly refuses file operations while another process holds a handle. */
const busy = (error: unknown) => ["EPERM", "EACCES", "EBUSY"].includes(code(error) ?? "")

async function retry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      if (!busy(error) || attempt >= 20) throw error
      await sleep(10 + attempt * 5)
    }
  }
}

async function read(file: string, now: number): Promise<{ pet: Pet; damaged: boolean }> {
  let text: string
  try {
    text = await retry(() => readFile(file, "utf8"))
  } catch (error) {
    if (code(error) === "ENOENT") return { pet: createPet(now), damaged: false }
    throw error
  }
  try {
    return { pet: normalize(JSON.parse(text), now), damaged: false }
  } catch {
    return { pet: createPet(now), damaged: true }
  }
}

/** Read-only snapshot with time decay applied. */
export async function load(file = statePath(), now = Date.now()): Promise<Pet> {
  return tick((await read(file, now)).pet, now)
}

async function lock(file: string): Promise<() => Promise<void>> {
  const dir = `${file}.lock`
  const deadline = Date.now() + LOCK_TIMEOUT
  await mkdir(dirname(file), { recursive: true })
  for (;;) {
    try {
      await mkdir(dir)
      return () => retry(() => rm(dir, { recursive: true, force: true }))
    } catch (error) {
      if (code(error) !== "EEXIST" && !busy(error)) throw error
    }
    const age = await stat(dir).then(
      (info) => Date.now() - info.mtimeMs,
      () => 0,
    )
    // A crashed process left the lock behind.
    if (age > STALE_LOCK) await rm(dir, { recursive: true, force: true }).catch(() => {})
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${dir}`)
    await sleep(5 + Math.random() * 20)
  }
}

/** Atomic read-modify-write. `change` receives the latest saved pet. */
export async function update<T extends { pet: Pet }>(
  change: (pet: Pet, now: number) => T,
  file = statePath(),
): Promise<T> {
  const release = await lock(file)
  try {
    const now = Date.now()
    const { pet, damaged } = await read(file, now)
    // Keep a damaged file for manual recovery instead of overwriting it.
    if (damaged) await retry(() => rename(file, `${file}.corrupt-${now}`))
    const result = change(pet, now)
    const temp = `${file}.${process.pid}.tmp`
    await writeFile(temp, JSON.stringify(result.pet, null, 2) + "\n", "utf8")
    await retry(() => rename(temp, file))
    return result
  } finally {
    await release()
  }
}
