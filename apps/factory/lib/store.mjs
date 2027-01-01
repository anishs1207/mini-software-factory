import { constants } from "node:fs";
import {
  access,
  copyFile,
  mkdir,
  readFile,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { parseRegistry } from "./tasks.ts";

export async function initializeRegistry(directory) {
  const filename = path.join(directory, "tasks.json");
  try {
    await access(filename);
    return filename;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(directory, { recursive: true });
  try {
    await copyFile(
      path.join(directory, "tasks.example.json"),
      filename,
      constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  return filename;
}

export async function updateTask(directory, id, patch) {
  if (
    !id ||
    typeof patch !== "object" ||
    patch === null ||
    Array.isArray(patch) ||
    (patch.id !== undefined && patch.id !== id)
  ) {
    throw new Error(
      "Provide a task ID and an object containing that task's changed fields.",
    );
  }
  await mkdir(directory, { recursive: true });
  const lock = path.join(directory, ".tasks.lock");
  let acquired = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      await mkdir(lock);
      acquired = true;
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      await setTimeout(100);
    }
  }
  if (!acquired)
    throw new Error(
      "Registry is busy. Retry when the other writer finishes; an interrupted writer may have left data/.tasks.lock.",
    );
  const temporary = path.join(directory, `.tasks-${randomUUID()}.tmp`);
  try {
    const filename = await initializeRegistry(directory);
    const registry = parseRegistry(
      JSON.parse(await readFile(filename, "utf8")),
    );
    if (registry.mode === "demo") registry.tasks = [];
    registry.mode = "live";
    const timestamp = new Date().toISOString();
    const index = registry.tasks.findIndex((task) => task.id === id);
    const task = {
      ...(index < 0 ? { createdAt: timestamp } : registry.tasks[index]),
      ...patch,
      id,
      updatedAt: timestamp,
    };
    if (index < 0) registry.tasks.push(task);
    else registry.tasks[index] = task;
    registry.updatedAt = timestamp;
    const next = parseRegistry(registry);
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, {
      flag: "wx",
    });
    await rename(temporary, filename);
    return next;
  } finally {
    try {
      await unlink(temporary).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
    } finally {
      await rmdir(lock);
    }
  }
}
