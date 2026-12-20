import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { promisify } from "node:util"
import { reward } from "../src/core/pet.ts"
import { load, statePath, update } from "../src/store.ts"

const root = await mkdtemp(join(tmpdir(), "pet-"))
after(() => rm(root, { recursive: true, force: true }))

test("the state path can be overridden", () => {
  assert.equal(statePath({ OPENCODE_PET_STATE: "x.json" }), "x.json")
  assert.equal(statePath({ XDG_DATA_HOME: "d" }), join("d", "opencode-pet", "pet.json"))
})

test("concurrent updates from several processes are not lost", async () => {
  const file = join(root, "shared", "pet.json")
  const store = new URL("../src/store.ts", import.meta.url).href
  const rules = new URL("../src/core/pet.ts", import.meta.url).href
  const script = `
    import { update } from ${JSON.stringify(store)}
    import { reward } from ${JSON.stringify(rules)}
    const file = ${JSON.stringify(file)}
    await Promise.all(Array.from({ length: 10 }, () =>
      update((pet, now) => ({ pet: reward(pet, "tool", now) }), file)))
  `
  const run = () => promisify(execFile)(process.execPath, ["--input-type=module", "-e", script])
  await Promise.all([run(), run(), run()])
  assert.equal((await load(file)).xp, 30)
  assert.deepEqual(await readdir(join(root, "shared")), ["pet.json"])
})

test("a damaged file is backed up", async () => {
  const file = join(root, "damaged.json")
  await writeFile(file, "{ nope")
  await update((pet, now) => ({ pet: reward(pet, "tool", now) }), file)
  assert.equal((await load(file)).xp, 1)
  assert.ok((await readdir(root)).some((name) => name.startsWith("damaged.json.corrupt-")))
})
