import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir, userInfo } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { RuntimeClient } from "../dist-runtime/src/runtime/control-client.js";
import { macRuntimeServicePlist } from "../dist-runtime/src/runtime/mac-runtime-service.js";
import { updateRuntime } from "../dist-runtime/src/server/runtime-update.js";

const [previous, candidate, mode = "npm"] = process.argv.slice(2);
if (!previous || !candidate || !["npm", "migrated"].includes(mode)) throw new Error("Pass the previous and candidate archives and npm or migrated");
const mac = process.platform === "darwin";
const bundled = mode === "migrated";
if (bundled && !mac) throw new Error("The migrated fixture requires macOS");
const archive = path.resolve(candidate);
const work = await realpath(await mkdtemp(path.join(tmpdir(), "sharkbay-upgrade-")));
const label = mac ? "xyz.sharkbay.runtime.qa-" + process.pid : "sharkbay-qa-" + process.pid + ".service";
const service = mac ? path.join(homedir(), "Library/LaunchAgents", label + ".plist")
  : path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "systemd/user", label);
const profile = path.join(work, "profile"), config = path.join(work, "custom-config.json"), receipt = path.join(work, "migration.json");
const port = 30000 + process.pid % 20000;
const domain = "gui/" + userInfo().uid;
const root = bundled ? path.join(work, "runtime-old") : path.join(work, "installed/node_modules/@sharkbay/runtime");
const cli = path.join(root, "dist-runtime/src/server/cli.js");
const updateState = path.join(work, "updates");
const run = (bin, args) => execFileSync(bin, args, { encoding: "utf8" });
const realFetch = globalThis.fetch;
async function connect() {
  for (let i = 0; i < 80; i++) {
    const client = await RuntimeClient.connect(profile).catch(() => undefined);
    if (client) return client;
    await delay(150);
  }
  throw new Error("Fixture did not start: " + await readFile(path.join(work, "service.log"), "utf8").catch(() => ""));
}
try {
  await mkdir(profile);
  await writeFile(config, JSON.stringify({ configuredProjects: [work], disabledPluginIds: ["bundled.codegraph"] }));
  if (bundled) {
    await mkdir(root);
    run("tar", ["-xzf", path.resolve(previous), "-C", root]);
  } else {
    run("npm", ["install", "--prefix", path.join(work, "installed"), "--no-audit", "--no-fund", path.resolve(previous)]);
  }
  const node = bundled ? path.join(root, "bin/node") : process.execPath;
  const previousVersion = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).version;
  const guard = path.join(work, "fail-candidate.cjs");
  const failureMarker = path.join(work, "reject-candidate");
  await writeFile(guard, `const fs = require("node:fs"), path = require("node:path");
    if (fs.existsSync(${JSON.stringify(failureMarker)}) && process.argv.includes("serve")
      && require(path.resolve(path.dirname(process.argv[1]), "../../../package.json")).version !== ${JSON.stringify(previousVersion)}) process.exit(0);`);
  const args = [node, cli, "serve", "--background", "--data-dir", profile, "--config", config, "--port", String(port)];
  if (bundled) {
    const attempt = randomUUID();
    await writeFile(receipt, JSON.stringify({ phase: "staged", attempt, userDataPath: profile, configPath: config,
      service: { label, node, port, lan: false } }), { mode: 0o600 });
    await writeFile(receipt + "." + attempt + ".decision", JSON.stringify({ phase: "committed", snapshot: "snapshot-QATEST" }), { mode: 0o600 });
    args.push("--migration-record", receipt, "--migration-service", label, "--migration-attempt", attempt);
  }
  await mkdir(path.dirname(service), { recursive: true });
  const log = path.join(work, "service.log");
  await writeFile(service, mac ? macRuntimeServicePlist(label, args, { PATH: process.env.PATH, NODE_OPTIONS: "--require=" + guard }, log)
    : `[Unit]\nDescription=SharkBay update fixture\n[Service]\nExecStart=${[":" + args[0], ...args.slice(1)].map(w => JSON.stringify(w)).join(" ")}\nEnvironment="NODE_OPTIONS=--require=${guard}"\nRestart=on-failure\n[Install]\nWantedBy=default.target\n`, { flag: "wx", mode: 0o600 });
  if (mac) run("/bin/launchctl", ["bootstrap", domain, service]);
  else { run("systemctl", ["--user", "daemon-reload"]); run("systemctl", ["--user", "start", label]); }
  const data = await readFile(archive);
  const hash = createHash("sha256").update(data).digest("hex");
  const version = path.basename(archive).match(/^sharkbay-runtime-(\d+\.\d+\.\d+)/)[1];
  let digest = hash;
  globalThis.fetch = async (input, options) => {
    const url = String(input);
    if (url === "https://api.github.com/repos/SharkUI/SharkBay/releases/latest") return Response.json({
      tag_name: "v" + version, draft: false, prerelease: false, assets: [{ name: path.basename(archive), digest: "sha256:" + digest }] });
    if (url === "https://github.com/SharkUI/SharkBay/releases/download/v" + version + "/" + path.basename(archive)) {
      const response = new Response(data);
      Object.defineProperty(response, "url", { value: url });
      return response;
    }
    return realFetch(input, options);
  };
  const update = () => updateRuntime(cli, label, updateState);
  const old = await connect();
  const { pid } = await old.call("hello", { protocol: 1 });
  const terminal = await old.call("terminal.create", { cwdUri: "local:" + work });
  await assert.rejects(update(), /Finish active/);
  assert.equal((await old.call("hello", { protocol: 1 })).pid, pid);
  assert.equal((await old.call("terminal.list"))[0].session.pid, terminal.pid);
  await old.call("terminal.close", { sessionId: terminal.id });
  digest = "0".repeat(64);
  await assert.rejects(update(), /checksum/i);
  assert.equal((await old.call("hello", { protocol: 1 })).pid, pid);
  digest = hash;
  old.dispose();
  await writeFile(failureMarker, "");
  await assert.rejects(update(), /did not become ready/);
  const rolledBack = await connect();
  assert.deepEqual((await rolledBack.call("config.get")).configuredProjects, [work]);
  rolledBack.dispose();
  await rm(failureMarker);
  await update();
  const next = await connect();
  const hello = await next.call("hello", { protocol: 1 });
  assert.equal(hello.runtime.version, version);
  assert.notEqual(hello.pid, pid);
  assert.equal(hello.origin, "http://127.0.0.1:" + port);
  assert.deepEqual((await next.call("config.get")).configuredProjects, [work]);
  assert.equal((await realFetch(hello.origin)).status, 200);
  const fresh = await next.call("terminal.create", { cwdUri: "local:" + work });
  await assert.rejects(next.call("stopIfIdle"), /Finish active/);
  assert.equal((await next.call("terminal.list"))[0].session.pid, fresh.pid);
  await next.call("terminal.close", { sessionId: fresh.id });
  await update();
  assert.equal((await next.call("hello", { protocol: 1 })).pid, hello.pid);
  next.dispose();
  console.log("UPGRADE_OK", process.platform, mode, "busy refusal and PTY survival, corrupt download, failed activation rollback, actual restart, preserved profile/port, new WebUI and PTY, idempotent repeat");
} catch (error) {
  console.error(await readFile(path.join(work, "service.log"), "utf8").then(s => s.slice(-4500), () => ""));
  throw error;
} finally {
  globalThis.fetch = realFetch;
  const registered = mac ? spawnSync("/bin/launchctl", ["print", domain + "/" + label], { encoding: "utf8" }).stdout : "";
  const pid = Number(registered?.match(/^\s*pid = (\d+)$/m)?.[1] ?? 0);
  if (mac) spawnSync("/bin/launchctl", ["bootout", domain + "/" + label]);
  else spawnSync("systemctl", ["--user", "stop", label]);
  await rm(service, { force: true });
  if (!mac) spawnSync("systemctl", ["--user", "daemon-reload"]);
  for (let i = 0; pid && i < 100; i++) {
    try { process.kill(pid, 0); } catch { break; }
    await delay(100);
  }
  await rm(work, { recursive: true, force: true, maxRetries: 5 });
}
