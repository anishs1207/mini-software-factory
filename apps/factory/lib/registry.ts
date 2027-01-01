import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseRegistry, type Snapshot } from "./tasks";
import { initializeRegistry } from "./store.mjs";

export async function readRegistry(): Promise<Snapshot> {
  const checkedAt = new Date().toISOString();
  try {
    const filename = await initializeRegistry(path.join(process.cwd(), "data"));
    const contents = await readFile(filename, "utf8");
    return {
      registry: parseRegistry(JSON.parse(contents)),
      error: null,
      checkedAt,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { registry: null, error: null, checkedAt };
    }
    return {
      registry: null,
      error:
        "Could not read the task registry. Check data/tasks.json against the documented format.",
      checkedAt,
    };
  }
}
