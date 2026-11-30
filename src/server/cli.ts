#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { changeUserService } from "./user-service.js";

const [command, action, option, ...extra] = process.argv.slice(2);
const usage = "Usage: sharkbay serve [--lan] [--port 17777]\n       sharkbay service enable [--lan]\n       sharkbay service disable\n       sharkbay update";

try {
  if (command === "serve") {
    process.argv.splice(2, 1, "--host", "127.0.0.1");
    await import("./main.js");
  } else if (command === "service" && !extra.length
    && ((action === "enable" && (!option || option === "--lan")) || (action === "disable" && !option))) {
    await changeUserService(action, option === "--lan");
  } else if (command === "update" && !action) {
    const cli = fileURLToPath(import.meta.url);
    // Node 22.12 still gates SQLite behind a flag. The updater uses its process lock.
    if (!process.execArgv.includes("--experimental-sqlite")) {
      const child = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--experimental-sqlite", cli, "update"], { stdio: "inherit" });
      if (child.error) throw child.error;
      process.exitCode = child.status ?? 1;
    } else {
      const { updateRuntime } = await import("./runtime-update.js");
      await updateRuntime(cli);
    }
  } else if (!command || command === "--help" || command === "-h") {
    console.log(usage);
  } else {
    throw new Error(usage);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
