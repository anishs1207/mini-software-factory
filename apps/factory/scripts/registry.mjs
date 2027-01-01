import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { initializeRegistry, updateTask } from "../lib/store.mjs";

const directory = fileURLToPath(new URL("../data/", import.meta.url));
const [command, id, patchFile] = process.argv.slice(2);

try {
  if (command === "init") {
    console.log(`Registry ready: ${await initializeRegistry(directory)}`);
  } else if (command === "update" && id && patchFile) {
    const patch = JSON.parse(await readFile(patchFile, "utf8"));
    const registry = await updateTask(directory, id, patch);
    console.log(
      `Updated ${id}; ${registry.tasks.length} task(s) recorded at ${registry.updatedAt}.`,
    );
  } else {
    throw new Error(
      "Use data:init, or data:update -- TASK-ID /absolute/path/to/task-patch.json.",
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
