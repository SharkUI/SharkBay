import { createHash, randomUUID } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { access, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { RuntimeClient, defaultRuntimeDataPath, type RuntimeHello } from "../runtime/control-client.js";
import { macRuntimeServiceLabel, registeredMacRuntimeService } from "../runtime/mac-runtime-service.js";
import { readRuntimeMigration } from "../runtime/migration-state.js";
import { stageMigrationPackage, type MigrationPackage } from "../runtime/migration-package.js";

const cliPath = "dist-runtime/src/server/cli.js";
const repository = "https://github.com/SharkUI/SharkBay/releases/download";

type Asset = { name: string; digest: string };
type Release = { tag_name: string; draft: boolean; prerelease: boolean; assets: Asset[] };
type Service = { kind: "mac" | "linux"; file: string; label: string; loaded: boolean; pid: number };
type Target = { root: string; node: string; profile: string; service?: Service; migrationFile?: string; bundled?: boolean };

function run(command: string, args: string[]) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function exists(file: string) {
  return lstat(file).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
}

function rootFromCli(cli: string) {
  const root = path.resolve(path.dirname(cli), "../../..");
  if (cli !== path.join(root, cliPath)) throw new Error("Unrecognized SharkBay CLI installation: " + cli);
  return root;
}

async function detectTarget(installedCli: string | undefined, label: string): Promise<Target> {
  if (process.platform === "darwin") {
    const mac = await registeredMacRuntimeService(label);
    if (mac) {
      const { cli, node, userDataPath } = mac.profile;
      const migrationFile = mac.migration?.file ?? path.join(homedir(), "Library/Application Support/SharkBay/runtime-migration/profile.json");
      const record = await readRuntimeMigration(migrationFile);
      const adopted = record?.phase === "adopted" && record.service.label === label && record.cli === await realpath(cli);
      return { root: rootFromCli(cli), node, profile: userDataPath, bundled: !!mac.migration,
        migrationFile: mac.migration || adopted ? migrationFile : undefined,
        service: { kind: "mac", file: mac.file, label, loaded: !!mac.registered,
          pid: Number(mac.registered?.match(/^\s*pid = (\d+)$/m)?.[1] ?? 0) } };
    }
  }
  if (process.platform === "linux") {
    const file = path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "systemd/user", label);
    if (await exists(file)) {
      const content = await readFile(file, "utf8");
      const line = content.match(/^ExecStart=(.+)$/m)?.[1] ?? "";
      const words = line.match(/"(?:[^"\\]|\\.)*"/g) ?? [];
      const [exe, cli, cmd, bg, flag, profile] = words.map((word) => String(JSON.parse(word)).replaceAll("%%", "%"));
      if (words.join(" ") !== line || !exe?.startsWith(":/") || !path.isAbsolute(cli ?? "") || cmd !== "serve"
        || bg !== "--background" || flag !== "--data-dir" || !path.isAbsolute(profile ?? "")) throw new Error("Unrecognized SharkBay systemd service");
      const registered = run("systemctl", ["--user", "show", label, "-p", "FragmentPath", "--value"]);
      if (registered && await realpath(registered) !== await realpath(file)) throw new Error("SharkBay systemd service path differs from its registration");
      const pid = Number(run("systemctl", ["--user", "show", label, "-p", "MainPID", "--value"]));
      return { root: rootFromCli(cli!), node: exe.slice(1), profile: profile!, service: { kind: "linux", file, label, loaded: pid > 0, pid } };
    }
  }
  if (!installedCli) throw new Error("No installed Runtime found. Install the Runtime npm package first.");
  return { root: rootFromCli(await realpath(installedCli)), node: process.execPath, profile: process.env.SHARKBAY_RUNTIME_DATA_DIR || defaultRuntimeDataPath() };
}

export function updateAsset(release: Release, bundled: boolean): MigrationPackage {
  const version = release.tag_name?.match(/^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/)?.[1];
  if (!version || release.draft || release.prerelease) throw new Error("Expected a published stable SharkBay release");
  const name = `sharkbay-runtime-${version}${bundled ? "-macos-arm64.tar.gz" : ".tgz"}`;
  const digest = release.assets.find((asset) => asset.name === name)?.digest;
  if (!digest || !/^sha256:[a-f0-9]{64}$/.test(digest)) throw new Error("The release has no verified Runtime asset: " + name);
  return { version, sha256: digest.slice(7), url: `${repository}/v${version}/${name}` };
}

async function currentRuntime(target: Target, stopWhenIdle = false) {
  const client = await RuntimeClient.connect(target.profile).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT" && error.code !== "ECONNREFUSED") throw error;
    return undefined;
  });
  if (client) {
    try {
      const hello = await client.call<RuntimeHello>("hello", { protocol: 1 });
      const sessions = await client.call<{ session: { status: string } }[]>("terminal.list");
      if (sessions.some(({ session }) => session.status === "running")) throw new Error("Finish active SharkBay terminals, then run the update from another terminal.");
      if (!target.service || target.service.pid !== hello.pid) throw new Error("Stop the foreground Runtime before updating it.");
      if (stopWhenIdle && hello.runtime && hello.runtime.version !== "1.0.0") {
        await client.call("stopIfIdle");
      }
    } finally { client.dispose(); }
  } else if (target.service?.pid) throw new Error("The Runtime is starting or stopping. Retry when it is ready.");
}

function serviceAction(service: Service, start: boolean) {
  if (service.kind === "linux") run("systemctl", ["--user", start ? "start" : "stop", service.label]);
  else {
    const domain = "gui/" + userInfo().uid;
    run("/bin/launchctl", start ? ["bootstrap", domain, service.file] : ["bootout", domain + "/" + service.label]);
  }
}

async function waitReady(profile: string, version?: string) {
  const deadline = Date.now() + 20_000;
  do {
    const client = await RuntimeClient.connect(profile, 1000).catch(() => undefined);
    if (client) {
      try {
        const hello = await client.call<RuntimeHello>("hello", { protocol: 1 }, 1000);
        const web = await fetch(hello.origin, { signal: AbortSignal.timeout(2000) });
        await web.body?.cancel();
        if (web.ok && (!version || hello.runtime?.version === version)) return;
      } finally { client.dispose(); }
    }
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error("Updated Runtime did not become ready");
}

async function stageNpm(target: Target, work: string, asset: MigrationPackage) {
  const response = await fetch(asset.url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error("Unable to download Runtime: " + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(data).digest("hex") !== asset.sha256) throw new Error("Runtime download checksum mismatch");
  const tar = path.join(work, "runtime.tgz");
  await writeFile(tar, data, { flag: "wx" });
  const env = { ...process.env, PATH: path.dirname(target.node) + path.delimiter + process.env.PATH };
  execFileSync("npm", ["install", "--prefix", work, "--install-strategy=nested", "--no-audit", "--no-fund", "--omit=dev", tar], { env, stdio: "inherit" });
  return path.join(work, "node_modules/@sharkbay/runtime");
}

async function checkPackage(root: string, node: string, version: string) {
  const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  if (!["@sharkbay/runtime", "sharkbay"].includes(pkg.name) || pkg.version !== version) throw new Error("Staged Runtime version mismatch");
  await access(path.join(root, "dist/renderer/index.html"));
  run(node, [path.join(root, cliPath), "--help"]);
  execFileSync(node, ["-e", "require('better-sqlite3')(':memory:').close();require('@lydell/node-pty')"], { cwd: root });
}

type PendingUpdate = { target: Target; work: string; staged: string; version: string; plist?: string; record?: string };

function serviceLoaded(service: Service) {
  const result = service.kind === "mac"
    ? spawnSync("/bin/launchctl", ["print", "gui/" + userInfo().uid + "/" + service.label])
    : spawnSync("systemctl", ["--user", "is-active", "--quiet", service.label]);
  if (result.error) throw result.error;
  return result.status === 0;
}

async function waitStopped(pid: number) {
  if (!pid) return;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try { process.kill(pid, 0); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") return; throw error; }
    await delay(100);
  }
  throw new Error("Previous Runtime has not exited");
}

async function recoverUpdate(pending: PendingUpdate, journal: string) {
  const { target, work, staged, version, record, plist } = pending;
  if (!path.isAbsolute(target.root) || path.dirname(work) !== path.dirname(target.root)
    || !/^\.sharkbay-update-[a-zA-Z0-9]{6}$/.test(path.basename(work))) throw new Error("Invalid Runtime update recovery directory");
  const { service, migrationFile } = target;
  const backup = path.join(work, "previous");
  const client = await RuntimeClient.connect(target.profile, 1000).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT" && error.code !== "ECONNREFUSED") throw error;
    return undefined;
  });
  try {
    const hello = await client?.call<RuntimeHello>("hello", { protocol: 1 });
    const healthy = hello?.runtime?.version === version && await waitReady(target.profile, version).then(() => true, () => false);
    if (!healthy) {
      if (hello && hello.runtime?.version === version && service && serviceLoaded(service)) {
        await client!.call("stopIfIdle");
        serviceAction(service, false);
        await waitStopped(hello.pid);
      } else if (hello && hello.pid !== service?.pid) throw new Error("Another Runtime is using the update profile; recovery is paused.");
      if (!hello && service && serviceLoaded(service)) serviceAction(service, false);
      if (plist && service) await replaceFile(service.file, Buffer.from(plist, "base64"));
      if (record && migrationFile) await replaceFile(migrationFile, Buffer.from(record, "base64"));
      if (await exists(backup)) {
        if (await exists(target.root)) await rename(target.root, staged);
        await rename(backup, target.root);
      }
      if (service?.loaded && !serviceLoaded(service)) { serviceAction(service, true); await waitReady(target.profile); }
    }
  } finally { client?.dispose(); }
  await rm(journal);
  await rm(work, { recursive: true, force: true });
}

async function installRelease(target: Target, asset: MigrationPackage, journal: string) {
  const work = await mkdtemp(path.join(path.dirname(target.root), ".sharkbay-update-"));
  try {
    const staged = target.bundled
      ? (await stageMigrationPackage(path.dirname(target.root), asset)).directory
      : await stageNpm(target, work, asset);
    const node = target.bundled ? path.join(staged, "bin/node") : target.node;
    await checkPackage(staged, node, asset.version);
    const { service, migrationFile } = target;
    const record = migrationFile ? (await readFile(migrationFile)).toString("base64") : undefined;
    const plist = target.bundled && service ? (await readFile(service.file)).toString("base64") : undefined;
    const pending: PendingUpdate = { target, work, staged, version: asset.version, record, plist };
    await replaceFile(journal, Buffer.from(JSON.stringify(pending)));
    try {
      await currentRuntime(target, true);
      if (service?.loaded) { serviceAction(service, false); await waitStopped(service.pid); }
      if (target.bundled && service && plist) {
        const tmp = path.join(work, "service.plist");
        await writeFile(tmp, Buffer.from(plist, "base64"), { mode: 0o600 });
        const plistData = JSON.parse(run("/usr/bin/plutil", ["-convert", "json", "-o", "-", tmp]));
        const args = [node, path.join(staged, cliPath), ...plistData.ProgramArguments.slice(2)];
        run("/usr/bin/plutil", ["-replace", "ProgramArguments", "-json", JSON.stringify(args), tmp]);
        if (plistData.Program) run("/usr/bin/plutil", ["-replace", "Program", "-string", node, tmp]);
        await replaceFile(service.file, await readFile(tmp));
      } else {
        await rename(target.root, path.join(work, "previous"));
        await rename(staged, target.root);
      }
      if (migrationFile && record) {
        const next = JSON.parse(Buffer.from(record, "base64").toString());
        if (target.bundled) next.service.node = node;
        else next.version = asset.version;
        await replaceFile(migrationFile, Buffer.from(JSON.stringify(next) + "\n"));
      }
      if (service?.loaded) { serviceAction(service, true); await waitReady(target.profile, asset.version); }
      await rm(journal);
    } catch (error) {
      await recoverUpdate(pending, journal);
      throw error;
    }
  } finally {
    if (!await exists(journal)) await rm(work, { recursive: true, force: true });
  }
}

async function replaceFile(file: string, content: Buffer) {
  const tmp = file + "." + randomUUID();
  try {
    await writeFile(tmp, content, { flag: "wx", mode: 0o600 });
    await rename(tmp, file);
  } finally { await rm(tmp, { force: true }); }
}

export async function updateRuntime(installedCli?: string, label = process.platform === "darwin" ? macRuntimeServiceLabel : "sharkbay-runtime.service", state = path.join(homedir(), ".sharkbay", "updates")) {
  await mkdir(state, { recursive: true, mode: 0o700 });
  const dir = await lstat(state);
  if (!dir.isDirectory() || dir.uid !== userInfo().uid || (dir.mode & 0o077)) throw new Error("Runtime update state must be private to this user");
  const { DatabaseSync } = await import("node:sqlite");
  const lock = new DatabaseSync(path.join(state, "update.lock.sqlite"));
  try {
    try { lock.exec("BEGIN IMMEDIATE"); }
    catch (error) {
      if ((error as { errcode?: number }).errcode === 5) throw new Error("Another SharkBay update is in progress");
      throw error;
    }
    const journal = path.join(state, "pending.json");
    if (await exists(journal)) await recoverUpdate(JSON.parse(await readFile(journal, "utf8")), journal);
    const target = await detectTarget(installedCli, label);
    const current = JSON.parse(await readFile(path.join(target.root, "package.json"), "utf8"));
    if (target.bundled ? current.name !== "sharkbay" : current.name !== "@sharkbay/runtime") throw new Error("Expected an installed SharkBay Runtime package");
    const response = await fetch("https://api.github.com/repos/SharkUI/SharkBay/releases/latest", { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error("Unable to check GitHub Releases: " + response.status);
    const release: Release = await response.json();
    if (release.tag_name === "v" + current.version && !release.draft && !release.prerelease) {
      console.log("SharkBay Runtime " + current.version + " is up to date.");
      return;
    }
    const asset = updateAsset(release, !!target.bundled);
    if (asset.version.localeCompare(current.version, "en", { numeric: true }) < 0) throw new Error("Installed Runtime is newer than the latest stable release.");
    await currentRuntime(target);
    await installRelease(target, asset, journal);
    console.log("Updated SharkBay Runtime and WebUI to " + asset.version + ". Refresh open browser tabs.");
  } finally { lock.close(); }
}
