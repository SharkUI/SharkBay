import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
  cleanLocalExcludeContent,
  getHarnessUpdateStatus,
  installHarness,
  maintainHarness,
  isHarnessInstalled,
  prepareAgentLaunch,
  bootstrapPrompt,
  reviewPrompt,
  reserveReviewPath,
  artifactPrompt,
  reserveArtifactPath,
  BOOTSTRAP_PROMPT,
  uninstallHarness,
  updateHarnessFiles,
} from "../src/main/harness.js";
import { SharkBayCoreService } from "../src/core/core-service.js";
import { LocalProvider } from "../src/providers/local/local-provider.js";
import { CODEGRAPH_PLUGIN_ID, codeGraphBundledPlugin } from "../src/plugins/bundled/codegraph-detector.js";
import { PluginHost } from "../src/plugins/plugin-host.js";
import type { IpcRuntimeLike, TerminalCreateInput, TerminalSession } from "../src/shared/types.js";
import { makeTempRoot, makeTestRuntime, writeJson, writeText } from "./helpers.js";

const execFileAsync = promisify(execFile);

const harnessOptions = {
  githubLogin: "SharkUI",
  githubUserId: 3960864,
  machineId: "abcdef",
  agent: "codex",
  repo: "SharkUI/AIBF",
};

const localOnlyHarnessOptions = {
  githubLogin: "unknown",
  githubUserId: 0,
  machineId: "abcdef",
  agent: "codex",
};

class CaptureTerminalProvider extends LocalProvider {
  readonly terminalInputs: TerminalCreateInput[] = [];

  override createTerminal(_runtime: IpcRuntimeLike, input: TerminalCreateInput): Promise<TerminalSession> {
    this.terminalInputs.push(input);
    return Promise.resolve({
      id: `term-${this.terminalInputs.length}`,
      cwdUri: input.cwdUri,
      title: "Terminal",
      shell: "zsh",
      pid: null,
      status: "running",
      createdAt: "2026-05-27T00:00:00Z",
    });
  }
}

describe("harness install", () => {
  it("writes only local harness files and ignores the sharkbay directory", async () => {
    const root = await makeTempRoot("harness-harness");
    const repo = await createRealGitRepoFixture(root);

    await installHarness(repo, harnessOptions);

    await expect(isHarnessInstalled(repo)).resolves.toBe(true);
    await expect(fs.stat(path.join(repo, "AGENTS.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "CLAUDE.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "GEMINI.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "QWEN.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, ".kiro", "steering", "sharkbay-protocol.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, ".sharkbay", "harness", "instructions")).catch(() => null)).resolves.toBeNull();
    const protocol = await fs.readFile(path.join(repo, ".sharkbay", "harness", "protocol.md"), "utf8");
    expect(protocol).toContain("Repo: SharkUI/AIBF");
    expect(protocol).not.toContain("- Agent:");
    expect(protocol).toContain("agent: # e.g. Codex GPT-5.5");
    expect(protocol).toContain("sessionId: # omit this line if unavailable");
    expect(protocol).toContain(".sharkbay/harness/agent-session-id.sh");
    expect(protocol).toContain("branch: main");
    expect(protocol).toContain("Set `branch` to the current Git branch when the task is created.");
    expect(protocol).toContain("date -u +%Y-%m-%dT%H:%M:%SZ");
    expect(protocol).toContain("Never estimate, round, backfill, or fabricate timestamps.");
    expect(protocol).toContain("Use the actual task executor identity in `agent`");
    expect(protocol).toContain("## Code Intelligence");
    expect(protocol).toContain("This project has CodeGraph installed and configured.");
    expect(protocol).toContain("prefer CodeGraph over `rg`, `grep`, or broad file reads");
    expect(protocol).toContain("codegraph query <symbol-or-name>");
    expect(protocol).toContain('Use `codegraph context "what you need to understand"` only for initial');
    expect(protocol).toContain("## Agent-Initiated Artifact");
    expect(protocol).toContain(".sharkbay/harness/artifact.sh start --task-id <task-id>");
    expect(protocol).toContain("reserved artifact path immediately");
    expect(protocol).toContain("offers an isolated browser\npreview link");
    expect(protocol).toContain("## Agent-Initiated Review");
    expect(protocol).toContain(".sharkbay/harness/review.sh start --task-id <task-id>");
    expect(protocol).toContain("Without `--agent`, SharkBay uses the same agent as the parent terminal.");
    expect(protocol).toContain("--agent <agent-id>` to select another installed supported agent");
    expect(protocol).toContain("returns a run id and reserved report path without waiting");
    expect(protocol).toContain("cannot inspect multi-line editor state held inside an agent TUI");
    expect(protocol).toContain("marks the run failed\nand notifies the master agent");
    expect(protocol).toContain("review.sh status --run <run-id>");
    expect(protocol).toContain("review.sh wait` is a blocking fallback");
    expect(protocol).toContain("## Agent-Initiated Share");
    expect(protocol).toContain(".sharkbay/harness/share.sh --file <path>");
    expect(protocol).toContain("30 days from creation");
    expect(protocol).toContain("Team context is available only when this protocol is installed for a GitHub repo");
    expect(protocol).toContain("skip team-context searches and continue");
    expect(protocol).toContain("When the task is complete (and ready for team sync when sync is configured), add:");
    expect(protocol).toContain("When adding new content to an existing section, append it at the end of that");
    expect(protocol).toContain("add new Work or Verification bullets after the existing");
    const sessionHelper = await fs.stat(path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"));
    expect(sessionHelper.mode & 0o111).not.toBe(0);
    const sessionHelperText = await fs.readFile(path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "utf8");
    expect(sessionHelperText).toContain("*kiro*)");
    expect(sessionHelperText).toContain("*opencode*)");
    expect(sessionHelperText).toContain(".local\\/share\\/opencode\\/log");
    expect(sessionHelperText).toContain("SHARKBAY_RESTORED_SESSION_ID");
    expect(sessionHelperText).toContain("*claude*|*gemini*|*qwen*)");
    expect(sessionHelperText).toContain("codex|claude|gemini|kiro|opencode|qwen|dsh-tui");
    const artifactHelper = await fs.stat(path.join(repo, ".sharkbay", "harness", "open-artifact.sh"));
    expect(artifactHelper.mode & 0o111).not.toBe(0);
    const artifactHelperText = await fs.readFile(path.join(repo, ".sharkbay", "harness", "open-artifact.sh"), "utf8");
    expect(artifactHelperText).toContain("open_artifact");
    expect(artifactHelperText).toContain("sharkbay-hook");
    expect(artifactHelperText).toContain("SHARKBAY_HOOK_CLIENT");
    const artifactControl = await fs.stat(path.join(repo, ".sharkbay", "harness", "artifact.sh"));
    expect(artifactControl.mode & 0o111).not.toBe(0);
    const artifactControlText = await fs.readFile(path.join(repo, ".sharkbay", "harness", "artifact.sh"), "utf8");
    expect(artifactControlText).toContain("artifact-$command");
    expect(artifactControlText).toContain("sharkbay-review-control");
    const reviewHelper = await fs.stat(path.join(repo, ".sharkbay", "harness", "review.sh"));
    expect(reviewHelper.mode & 0o111).not.toBe(0);
    const reviewHelperText = await fs.readFile(path.join(repo, ".sharkbay", "harness", "review.sh"), "utf8");
    expect(reviewHelperText).toContain("sharkbay-review-control");
    expect(reviewHelperText).not.toContain("sharkbay-hook");
    const exclude = await fs.readFile(path.join(repo, ".git", "info", "exclude"), "utf8");
    expect(exclude).toContain("/.sharkbay/");
    expect(exclude).not.toContain("/AGENTS.md");
    expect(exclude).not.toContain("/CLAUDE.md");
  });

  it("shares only the specified project file and prints the signed link only after upload", async () => {
    const root = await makeTempRoot("harness-share");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);
    const helper = path.join(repo, ".sharkbay/harness/share.sh");
    const file = "report #1 中文.bin";
    const content = Buffer.from([0, 255, 1, 42]);
    await fs.writeFile(path.join(repo, file), content);
    const requests: { method: string; body: Buffer; checksum?: string }[] = [];
    let uploadStatus = 200;
    const url = "https://example.test/download";
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const part of req) chunks.push(part);
      requests.push({ method: req.method!, body: Buffer.concat(chunks), checksum: req.headers["x-amz-checksum-sha256"] as string });
      if (req.url === "/api/share") res.end(JSON.stringify({ uploadUrl: origin + "/upload", url }));
      else { res.writeHead(uploadStatus); res.end(); }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as import("node:net").AddressInfo).port;
    const env = { PATH: path.dirname(process.execPath) + ":/usr/bin:/bin", SHARKBAY_SHARE_API: origin };
    const share = (name: string) => execFileAsync(helper, ["--file", name], { cwd: repo, env });
    try {
      await fs.symlink(root, path.join(repo, "outside"));
      await fs.symlink(file, path.join(repo, "link"));
      await writeText(path.join(root, "private"), "private");
      await expect(execFileAsync(helper, [], { env })).rejects.toMatchObject({ code: 2, stdout: "" });
      for (const invalid of [".", "missing", "link", "../private", "outside/private"]) {
        await expect(share(invalid)).rejects.toMatchObject({ stdout: "" });
      }
      expect(requests).toHaveLength(0);
      expect((await share(file)).stdout).toBe(url + "\n");
      expect(requests.map(r => r.method)).toEqual(["POST", "PUT"]);
      const digest = createHash("sha256").update(content).digest();
      expect(JSON.parse(requests[0]!.body.toString())).toEqual({
        githubUserId: "3960864", machineId: "abcdef", fileName: file, bytes: content.length, sha256: digest.toString("hex"),
      });
      expect(requests[1]).toMatchObject({ body: content, checksum: digest.toString("base64") });
      uploadStatus = 403;
      await expect(share(file)).rejects.toMatchObject({ stdout: "", stderr: expect.stringContaining("403") });
    } finally { server.close(); }
  });

  it("uses the native Kiro V3 session id before the restore id, even with a Claude model", async () => {
    const root = await makeTempRoot("harness-kiro-session");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);
    const helper = path.join(repo, ".sharkbay", "harness", "agent-session-id.sh");
    const sessionId = "sess_5129eadb-161a-40de-8b6a-764d2176f724";
    const run = (native: string, restored: string) => execFileAsync("sh", [helper, "Kiro Claude Fable"], {
      cwd: repo, env: { ...process.env, HOME: root, KIRO_SESSION_ID: native, SHARKBAY_RESTORED_SESSION_ID: restored },
    });
    expect((await run(sessionId, "")).stdout.trim()).toBe(sessionId);
    expect((await run(sessionId, "older")).stdout.trim()).toBe(sessionId);
    expect((await run("", "restored")).stdout.trim()).toBe("restored");
  });

  it("uses the native dsh-TUI session id and falls back only to an explicit restore", async () => {
    const root = await makeTempRoot("harness-dsh-session");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);
    const helper = path.join(repo, ".sharkbay", "harness", "agent-session-id.sh");
    const run = (agent: string, native: string, restored: string) => execFileAsync("sh", [helper, agent], {
      cwd: repo, env: { ...process.env, DSH_SESSION_ID: native, SHARKBAY_RESTORED_SESSION_ID: restored, SHARKBAY_SESSION_ID: "unrelated" },
    });
    expect((await run("dsh-TUI DeepSeek", "session-abc", "older")).stdout.trim()).toBe("session-abc");
    expect((await run("dst", "", "restored")).stdout.trim()).toBe("restored");
    await expect(run("dsh-tui", "", "")).rejects.toMatchObject({ code: 1 });
  });

  it("returns restored session id directly from the restore environment", async () => {
    const root = await makeTempRoot("harness-restored-session");
    const repo = await createRealGitRepoFixture(root);
    const workspace = await fs.realpath(repo);
    await installHarness(repo, harnessOptions);

    const sessionId = "33333333-3333-4333-8333-333333333333";
    const { stdout } = await execFileAsync("sh", [path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "codex"], {
      cwd: workspace,
      env: { ...process.env, CODEX_THREAD_ID: "", SHARKBAY_RESTORED_SESSION_ID: sessionId },
    });

    expect(stdout.trim()).toBe(sessionId);
  });

  it("resolves Codex session id from the Codex thread environment", async () => {
    const root = await makeTempRoot("harness-codex-thread-session");
    const repo = await createRealGitRepoFixture(root);
    const workspace = await fs.realpath(repo);
    await installHarness(repo, harnessOptions);

    const sessionId = "44444444-4444-4444-8444-444444444444";
    const { stdout } = await execFileAsync("sh", [path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "codex"], {
      cwd: workspace,
      env: { ...process.env, CODEX_THREAD_ID: sessionId, SHARKBAY_RESTORED_SESSION_ID: "" },
    });

    expect(stdout.trim()).toBe(sessionId);
  });

  it("prefers the current Codex thread over a stale restored session id", async () => {
    const root = await makeTempRoot("harness-codex-switched-session");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);

    const sessionId = "55555555-5555-4555-8555-555555555555";
    const { stdout } = await execFileAsync("sh", [path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "codex"], {
      cwd: repo,
      env: { ...process.env, CODEX_THREAD_ID: sessionId, SHARKBAY_RESTORED_SESSION_ID: "33333333-3333-4333-8333-333333333333" },
    });

    expect(stdout.trim()).toBe(sessionId);
  });

  it("keeps another agent's restored session independent of the Codex thread", async () => {
    const root = await makeTempRoot("harness-claude-restored-session");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);

    const sessionId = "33333333-3333-4333-8333-333333333333";
    const { stdout } = await execFileAsync("sh", [path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "claude"], {
      cwd: repo,
      env: { ...process.env, CODEX_THREAD_ID: "55555555-5555-4555-8555-555555555555", SHARKBAY_RESTORED_SESSION_ID: sessionId },
    });

    expect(stdout.trim()).toBe(sessionId);
  });

  it("resolves Codex session id from an ancestor transcript with current metadata", async () => {
    const root = await makeTempRoot("harness-codex-session");
    const repo = await createRealGitRepoFixture(root);
    const workspace = await fs.realpath(repo);
    await installHarness(repo, harnessOptions);

    const home = path.join(root, "home");
    const transcript = path.join(home, ".codex", "sessions", "2026", "07", "01", "rollout-current.jsonl");
    const sessionId = "019f1e00-b4e1-7ec3-8de1-3c74e63596aa";
    await writeText(transcript, `${JSON.stringify({
      timestamp: "2026-07-01T14:06:31.067Z",
      type: "session_meta",
      payload: {
        session_id: sessionId,
        id: sessionId,
        cwd: workspace,
        originator: "codex-tui",
      },
    })}\n`);

    const bin = path.join(root, "bin");
    await writeText(path.join(bin, "lsof"), [
      "#!/bin/sh",
      "if [ \"$2\" = \"4242\" ]; then",
      `  printf '%s\\n' 'codex 4242 shark txt REG 1,2 1 ${transcript}'`,
      "fi",
      "",
    ].join("\n"));
    await writeText(path.join(bin, "ps"), [
      "#!/bin/sh",
      "if [ \"$4\" = \"4242\" ]; then",
      "  printf '1\\n'",
      "else",
      "  printf '4242\\n'",
      "fi",
      "",
    ].join("\n"));
    await fs.chmod(path.join(bin, "lsof"), 0o755);
    await fs.chmod(path.join(bin, "ps"), 0o755);

    const { stdout } = await execFileAsync("sh", [path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "codex"], {
      cwd: workspace,
      env: { ...process.env, HOME: home, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CODEX_THREAD_ID: "", SHARKBAY_RESTORED_SESSION_ID: "" },
    });

    expect(stdout.trim()).toBe(sessionId);
  });

  it("resolves OpenCode session id from the active process logs", async () => {
    const root = await makeTempRoot("harness-opencode-session");
    const repo = await createRealGitRepoFixture(root);
    const workspace = await fs.realpath(repo);
    await installHarness(repo, harnessOptions);

    const home = path.join(root, "home");
    const logDir = path.join(home, ".local", "share", "opencode", "log");
    const mainLog = path.join(logDir, "2026-05-21T152022.log");
    const sessionLog = path.join(logDir, "2026-05-21T152023.log");
    const sessionId = "ses_1b4e0115bffeHMF5TVmEhAbyhJ";
    await writeText(mainLog, "INFO service=default args=[] process_role=main run_id=c21572ad opencode\n");
    await writeText(sessionLog, [
      `INFO service=session id=${sessionId} directory=${workspace} path= title=New session created`,
      `INFO service=permission permission=bash pattern=.sharkbay/harness/agent-session-id.sh "OpenCode" evaluated`,
      `INFO service=session.processor session.id=${sessionId} messageID=msg_123 process`,
      "",
    ].join("\n"));

    const bin = path.join(root, "bin");
    await writeText(path.join(bin, "ps"), [
      "#!/bin/sh",
      "case \"$2\" in",
      "  command=) echo opencode ;;",
      "  ppid=) echo 1 ;;",
      "esac",
      "",
    ].join("\n"));
    await writeText(path.join(bin, "lsof"), [
      "#!/bin/sh",
      `printf '%s\\n' 'opencode 48565 shark txt REG 1,2 1 ${mainLog}'`,
      `printf '%s\\n' 'opencode 48565 shark txt REG 1,2 1 ${sessionLog}'`,
      "",
    ].join("\n"));
    await writeText(path.join(bin, "opencode"), [
      "#!/bin/sh",
      "if [ \"$1\" = db ] && [ \"$2\" = path ]; then",
      `  printf '%s\\n' '${path.join(home, ".local", "share", "opencode", "opencode.db")}'`,
      "  exit 0",
      "fi",
      "cat <<'JSON'",
      "[",
      "  {",
      `    "id": "${sessionId}",`,
      `    "directory": "${workspace}",`,
      "    \"path\": \"\"",
      "  }",
      "]",
      "JSON",
      "",
    ].join("\n"));
    await fs.chmod(path.join(bin, "ps"), 0o755);
    await fs.chmod(path.join(bin, "lsof"), 0o755);
    await fs.chmod(path.join(bin, "opencode"), 0o755);

    const { stdout } = await execFileAsync("sh", [path.join(repo, ".sharkbay", "harness", "agent-session-id.sh"), "opencode"], {
      cwd: workspace,
      env: { ...process.env, HOME: home, PATH: `${bin}${path.delimiter}${process.env.PATH}`, SHARKBAY_RESTORED_SESSION_ID: "" },
    });

    expect(stdout.trim()).toBe(sessionId);
  });

  it("installs without touching existing user root instruction files", async () => {
    const root = await makeTempRoot("harness-harness-conflict");
    const repo = await createRealGitRepoFixture(root);
    const agentsPath = path.join(repo, "AGENTS.md");
    await writeText(agentsPath, "# Existing agent rules\n");

    await installHarness(repo, harnessOptions);

    await expect(fs.readFile(agentsPath, "utf8")).resolves.toBe("# Existing agent rules\n");
    await expect(isHarnessInstalled(repo)).resolves.toBe(true);
  });

  it("installs into a directory that is not a git worktree", async () => {
    const root = await makeTempRoot("harness-harness-no-git");
    const repo = path.join(root, "plain-folder");
    await fs.mkdir(repo, { recursive: true });

    await installHarness(repo, localOnlyHarnessOptions);
    await expect(isHarnessInstalled(repo)).resolves.toBe(true);
    const protocol = await fs.readFile(path.join(repo, ".sharkbay", "harness", "protocol.md"), "utf8");
    expect(protocol).toContain("Repo: ");
    expect(protocol).toContain("GitHub login: unknown");
    expect(protocol).toContain("GitHub user id: 0");
    expect(protocol).toContain("Team context is available only when this protocol is installed for a GitHub repo");
    expect(protocol).toContain("skip team-context searches and continue");
    // No .git/info/exclude should be created for non-git projects
    await expect(fs.stat(path.join(repo, ".git")).catch(() => null)).resolves.toBeNull();
  });

  it("reports harness drift and updates managed files only when requested", async () => {
    const root = await makeTempRoot("harness-harness-update");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);
    const protocolPath = path.join(repo, ".sharkbay", "harness", "protocol.md");
    const helperPath = path.join(repo, ".sharkbay", "harness", "agent-session-id.sh");
    const sharePath = path.join(repo, ".sharkbay/harness/share.sh");
    const originalProtocol = await fs.readFile(protocolPath, "utf8");
    await writeText(protocolPath, `${originalProtocol}\n# local stale copy\n`);
    await fs.rm(helperPath);
    await fs.rm(sharePath);

    const staleStatus = await getHarnessUpdateStatus(repo);
    expect(staleStatus).toEqual({
      required: true,
      files: [
        { path: ".sharkbay/harness/protocol.md", reason: "changed" },
        { path: ".sharkbay/harness/agent-session-id.sh", reason: "missing" },
        { path: ".sharkbay/harness/share.sh", reason: "missing" },
      ],
    });

    await expect(prepareAgentLaunch(repo, "codex", "codex")).resolves.toMatchObject({ injected: true });
    await expect(fs.readFile(protocolPath, "utf8")).resolves.toBe(`${originalProtocol}\n# local stale copy\n`);
    await expect(fs.stat(helperPath).catch(() => null)).resolves.toBeNull();

    await expect(updateHarnessFiles(repo)).resolves.toEqual({ required: false, files: [] });
    await expect(fs.readFile(protocolPath, "utf8")).resolves.toBe(originalProtocol);
    const helperStat = await fs.stat(helperPath);
    expect(helperStat.mode & 0o111).not.toBe(0);
    expect((await fs.stat(sharePath)).mode & 0o111).not.toBe(0);
  });

  it("injects a protocol bootstrap prompt without creating agent entry files", async () => {
    const root = await makeTempRoot("harness-bootstrap");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);

    const result = await prepareAgentLaunch(repo, "codex", "codex", { codeGraphEnabled: true });

    expect(result.injected).toBe(true);
    expect(result.initialCommand).toContain("codex 'I'\\''m working in SharkBay Task Protocol mode");
    expect(result.initialCommand).toContain(".sharkbay/harness/protocol.md");
    expect(bootstrapPrompt({ codeGraphEnabled: true, locale: "en" })).toBe([
      "I'm working in SharkBay Task Protocol mode for this project.",
      "Please read `.sharkbay/harness/protocol.md` first and follow it for the rest of this session.",
      "CodeGraph is installed and configured for this project; when searching or understanding project code, use CodeGraph before rg/grep/ broad file reads.",
      "If a later request involves editing project files, generating persisted project artifacts, running a multi-step implementation or verification workflow, or preparing a commit, create or update the required task under `.sharkbay/tasks/` before making project changes.",
      "Keep Files and Work updated while working; finish by filling Summary and Verification; record the commit hash if a commit is produced.",
      "Treat `.sharkbay/team-context/` as read-only.",
      "If `AGENTS.md` exists at the project root, also read it and follow its instructions.",
      "SharkBay supports asynchronous agent-initiated artifacts; see `Agent-Initiated Artifact` in `.sharkbay/harness/protocol.md` before starting one.",
      "SharkBay supports asynchronous agent-initiated reviews; see `Agent-Initiated Review` in `.sharkbay/harness/protocol.md` before starting one.",
    ].join(" "));
    expect(bootstrapPrompt({ codeGraphEnabled: true, locale: "en" })).not.toContain("review.sh start");
    expect(BOOTSTRAP_PROMPT).not.toContain("CodeGraph is installed and configured");
    await expect(fs.stat(path.join(repo, "AGENTS.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "QWEN.md")).catch(() => null)).resolves.toBeNull();
  });

  it("upgrades a released helper and restores missing managed files without replacing local edits", async () => {
    const repo = await createRealGitRepoFixture(await makeTempRoot("harness-auto-upgrade"));
    await installHarness(repo, harnessOptions);
    const manifest = path.join(repo, ".sharkbay/harness/managed-files.json");
    const review = path.join(repo, ".sharkbay/harness/review.sh");
    const artifact = path.join(repo, ".sharkbay/harness/artifact.sh");
    const opener = path.join(repo, ".sharkbay/harness/open-artifact.sh");
    const expectedReview = await fs.readFile(review, "utf8");
    // The review helper shipped in v0.3.5, before the control clients were relocated.
    const oldReview = "#!/bin/sh\nset -eu\n\ncommand=\"${1:-}\"\n[ -n \"$command\" ] || { echo 'Usage: review.sh <start|status|wait|cancel|complete> [options]' >&2; exit 2; }\nshift\ncase \"$command\" in start|status|wait|cancel|complete) ;; *) echo \"Unknown review command: $command\" >&2; exit 2 ;; esac\n\nscript_dir=\"$(cd \"$(dirname \"$0\")\" && pwd)\"\nrepo_root=\"$(cd \"$script_dir/../..\" && pwd)\"\nclient=\"$HOME/Library/Application Support/SharkBay/bin/sharkbay-review-control\"\n[ -x \"$client\" ] || { echo 'SharkBay Review control client is unavailable' >&2; exit 1; }\n\nexec \"$client\" \"$command\" \"$@\" --repo \"$repo_root\"\n";
    const customArtifact = "#!/bin/sh\n# local artifact helper\nexit 0\n";
    await fs.rm(manifest);
    await fs.writeFile(review, oldReview);
    await fs.writeFile(artifact, customArtifact);
    await fs.rm(opener);
    const task = path.join(repo, ".sharkbay/tasks/keep.md");
    await fs.writeFile(task, "Task contents");

    await expect(maintainHarness(repo)).resolves.toBe(true);
    await expect(fs.readFile(review, "utf8")).resolves.toBe(expectedReview);
    await expect(fs.readFile(artifact, "utf8")).resolves.toBe(customArtifact);
    expect((await fs.stat(opener)).mode & 0o111).not.toBe(0);
    await expect(fs.readFile(task, "utf8")).resolves.toBe("Task contents");
    await expect(fs.readFile(path.join(repo, ".sharkbay/machine-id"), "utf8")).resolves.toBe(harnessOptions.machineId);
    expect(JSON.parse(await fs.readFile(manifest, "utf8"))[".sharkbay/harness/artifact.sh"]).toBeUndefined();
    await expect(maintainHarness(repo)).resolves.toBe(false);
  });

  it("builds a status-specific, read-only review prompt", () => {
    const base = { taskId: "RVW7K2-u3960864-m81ae10", sourcePath: ".sharkbay/tasks/RVW7K2.md", reviewPath: ".sharkbay/reviews/RVW7K2-u3960864-m81ae10-abc.md", runId: "review-test", completionToken: "reviewer-capability" };

    const completed = reviewPrompt({ ...base, status: "completed" }, { codeGraphEnabled: true, locale: "en" });
    expect(completed).toContain("read-only review session");
    expect(completed).toContain("`RVW7K2-u3960864-m81ae10` (status: completed)");
    expect(completed).toContain(".sharkbay/tasks/RVW7K2.md");
    expect(completed).toContain("marked completed");
    expect(completed).toContain("CodeGraph is installed and configured");
    expect(completed).toContain("This is a review, not an implementation");
    // Writes its report to the review file, but nothing else.
    expect(completed).toContain(".sharkbay/reviews/RVW7K2-u3960864-m81ae10-abc.md");
    // Records the review back into the task file under a Reviews section.
    expect(completed).toContain("## Reviews");
    expect(completed).toContain("date -u +%Y-%m-%dT%H:%M:%SZ");
    expect(completed).toContain("review.sh complete --run review-test --report .sharkbay/reviews/RVW7K2-u3960864-m81ae10-abc.md --completion-token reviewer-capability");
    // Review must NOT pull the session into the harness/task protocol.
    expect(completed).not.toContain("create or update the required task");
    expect(completed).not.toContain(".sharkbay/harness/protocol.md");
    expect(completed).not.toContain("AGENTS.md");

    // With no review path (harness not installed) it stays chat-only, no record append.
    const noPathReviews = reviewPrompt({ taskId: "X", status: "completed" }, { locale: "en" });
    expect(noPathReviews).not.toContain("## Reviews");

    const active = reviewPrompt({ ...base, status: "active" }, { locale: "en" });
    expect(active).toContain("This task is in progress");
    expect(active).not.toContain("CodeGraph is installed and configured");

    const blocked = reviewPrompt({ ...base, status: "blocked" }, { locale: "en" });
    expect(blocked).toContain("This task is blocked");

    const abandoned = reviewPrompt({ ...base, status: "abandoned" }, { locale: "en" });
    expect(abandoned).toContain("This task was abandoned");

    const noPath = reviewPrompt({ taskId: "X", status: "active" }, { locale: "en" });
    expect(noPath).toContain("its task record under `.sharkbay/tasks/`");
    expect(noPath).toContain("Report your findings in this chat only");

    const zh = reviewPrompt({ ...base, status: "active" }, { locale: "zh-CN" });
    expect(zh).toContain("Respond in");
  });

  it("injects a review prompt override instead of the bootstrap prompt", async () => {
    const root = await makeTempRoot("harness-review");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);

    const prompt = reviewPrompt({ taskId: "RVW7K2-u3960864-m81ae10", status: "completed", sourcePath: ".sharkbay/tasks/RVW7K2.md" });
    const result = await prepareAgentLaunch(repo, "codex", "codex", { reviewPrompt: prompt });

    expect(result.injected).toBe(true);
    expect(result.bootstrapPrompt).toBe(prompt);
    expect(result.initialCommand).toContain("read-only review session");
    expect(result.initialCommand).not.toContain("I'\\''m working in SharkBay Task Protocol mode");
  });

  it("reserves a short, unique review report path per task tag", async () => {
    const repo = await makeTempRoot("harness-review-paths");
    const taskId = "RVW7K2-u3960864-m81ae10";

    const first = await reserveReviewPath(repo, taskId);
    const second = await reserveReviewPath(repo, taskId);

    // `<taskTag>-<6 char code>.md`, using only the first taskId segment.
    expect(first).toMatch(/^\.sharkbay\/reviews\/RVW7K2-[A-Z0-9]{6}\.md$/);
    expect(second).toMatch(/^\.sharkbay\/reviews\/RVW7K2-[A-Z0-9]{6}\.md$/);
    expect(first).not.toBe(second);

    // Each reserved path is created so launches do not collide and the dir exists.
    await expect(fs.stat(path.join(repo, first)).then((s) => s.isFile())).resolves.toBe(true);
    await expect(fs.stat(path.join(repo, second)).then((s) => s.isFile())).resolves.toBe(true);
  });

  it("builds an artifact-generation prompt", () => {
    const base = { taskId: "SHR4K2-u3960864-m81ae10", sourcePath: ".sharkbay/tasks/SHR4K2.md", artifactPath: ".sharkbay/artifacts/SHR4K2-ABC123.html", runId: "artifact-test", completionToken: "artifact-capability" };

    const prompt = artifactPrompt({ ...base, status: "completed" }, { codeGraphEnabled: true, locale: "en" });
    expect(prompt).toContain("task-artifact session");
    expect(prompt).toContain("`SHR4K2-u3960864-m81ae10` (status: completed)");
    expect(prompt).toContain(".sharkbay/tasks/SHR4K2.md");
    expect(prompt).toContain("self-contained static HTML page");
    expect(prompt).toContain("CodeGraph is installed and configured");
    // Writes only to the reserved artifact path.
    expect(prompt).toContain(".sharkbay/artifacts/SHR4K2-ABC123.html");
    expect(prompt).toContain("never touch files under `.sharkbay/team-context/`");
    // Agent-initiated runs complete through the control path so the file is validated and the parent is notified.
    expect(prompt).toContain("artifact.sh complete --run artifact-test --artifact .sharkbay/artifacts/SHR4K2-ABC123.html --completion-token artifact-capability");
    expect(prompt).toContain("isolated browser preview");
    // Records the artifact back into the task file under an Artifacts section.
    expect(prompt).toContain("## Artifacts");
    expect(prompt).toContain("date -u +%Y-%m-%dT%H:%M:%SZ");

    const noPath = artifactPrompt({ taskId: "X", status: "active" }, { locale: "en" });
    expect(noPath).toContain(".sharkbay/artifacts/<task-tag>-<name>.html");
    expect(noPath).toContain(".sharkbay/harness/open-artifact.sh <path>");
    expect(noPath).not.toContain("CodeGraph is installed and configured");

    const guiPrompt = artifactPrompt({ ...base, runId: undefined, completionToken: undefined, status: "completed" }, { locale: "en" });
    expect(guiPrompt).toContain(".sharkbay/harness/open-artifact.sh .sharkbay/artifacts/SHR4K2-ABC123.html");

    const zh = artifactPrompt({ ...base, status: "active" }, { locale: "zh-CN" });
    expect(zh).toContain("Respond in");
  });

  it("injects an artifact prompt override instead of the bootstrap prompt", async () => {
    const root = await makeTempRoot("harness-artifact");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);

    const prompt = artifactPrompt({ taskId: "SHR4K2-u3960864-m81ae10", status: "completed", sourcePath: ".sharkbay/tasks/SHR4K2.md" });
    const result = await prepareAgentLaunch(repo, "codex", "codex", { artifactPrompt: prompt });

    expect(result.injected).toBe(true);
    expect(result.bootstrapPrompt).toBe(prompt);
    expect(result.initialCommand).toContain("task-artifact session");
    expect(result.initialCommand).not.toContain("I'\\''m working in SharkBay Task Protocol mode");
  });

  it("reserves a short, unique artifact path per task tag", async () => {
    const repo = await makeTempRoot("harness-artifact-paths");
    const taskId = "SHR4K2-u3960864-m81ae10";

    const first = await reserveArtifactPath(repo, taskId);
    const second = await reserveArtifactPath(repo, taskId);

    // `.sharkbay/artifacts/<taskTag>-<6 char code>.html`, using only the first taskId segment.
    expect(first).toMatch(/^\.sharkbay\/artifacts\/SHR4K2-[A-Z0-9]{6}\.html$/);
    expect(second).toMatch(/^\.sharkbay\/artifacts\/SHR4K2-[A-Z0-9]{6}\.html$/);
    expect(first).not.toBe(second);

    // Each reserved path is created so launches do not collide and the dir exists.
    await expect(fs.stat(path.join(repo, first)).then((s) => s.isFile())).resolves.toBe(true);
    await expect(fs.stat(path.join(repo, second)).then((s) => s.isFile())).resolves.toBe(true);
  });

  it("passes an artifact payload through to terminal creation", async () => {
    const runtime = await makeTestRuntime("harness-artifact-passthrough");
    const provider = new CaptureTerminalProvider();
    const core = new SharkBayCoreService([provider], new PluginHost());

    await core.createTerminal(runtime, {
      cwdUri: "local:/tmp/project",
      agentId: "codex",
      initialCommand: "codex",
      artifact: { taskId: "SHR4K2-u3960864-m81ae10", status: "completed", sourcePath: ".sharkbay/tasks/SHR4K2.md" },
    });

    expect(provider.terminalInputs[0]?.artifact).toEqual({
      taskId: "SHR4K2-u3960864-m81ae10",
      status: "completed",
      sourcePath: ".sharkbay/tasks/SHR4K2.md",
    });
  });

  it("passes CodeGraph plugin enabled state into terminal bootstrap preparation", async () => {
    const runtime = await makeTestRuntime("harness-bootstrap-codegraph-enabled");
    const provider = new CaptureTerminalProvider();
    const host = new PluginHost();
    host.registerPlugin(codeGraphBundledPlugin(), { source: "bundled" });
    const core = new SharkBayCoreService([provider], host);

    await core.createTerminal(runtime, { cwdUri: "local:/tmp/project", agentId: "codex", initialCommand: "codex" });
    expect(provider.terminalInputs[0]?.protocolBootstrap?.codeGraphEnabled).toBe(true);

    core.setPluginEnabled(CODEGRAPH_PLUGIN_ID, false);
    await core.createTerminal(runtime, {
      cwdUri: "local:/tmp/project",
      agentId: "codex",
      initialCommand: "codex",
      protocolBootstrap: { codeGraphEnabled: true },
    });
    expect(provider.terminalInputs[1]?.protocolBootstrap?.codeGraphEnabled).toBe(false);
  });

  it("passes a review payload through to terminal creation", async () => {
    const runtime = await makeTestRuntime("harness-review-passthrough");
    const provider = new CaptureTerminalProvider();
    const core = new SharkBayCoreService([provider], new PluginHost());

    await core.createTerminal(runtime, {
      cwdUri: "local:/tmp/project",
      agentId: "codex",
      initialCommand: "codex",
      review: { taskId: "RVW7K2-u3960864-m81ae10", status: "completed", sourcePath: ".sharkbay/tasks/RVW7K2.md" },
    });

    expect(provider.terminalInputs[0]?.review).toEqual({
      taskId: "RVW7K2-u3960864-m81ae10",
      status: "completed",
      sourcePath: ".sharkbay/tasks/RVW7K2.md",
    });
  });

  it("keeps existing user entry files unchanged during bootstrap preparation", async () => {
    const root = await makeTempRoot("harness-bootstrap-existing-entry");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);
    await writeText(path.join(repo, "CLAUDE.md"), "# Project Claude Rules\n\nKeep this text.\n");

    const result = await prepareAgentLaunch(repo, "claude", "claude");

    expect(result.injected).toBe(true);
    const sessionMatch = result.initialCommand.match(/^SHARKBAY_SESSION_ID='([^']+)' claude '--session-id' '([^']+)'/);
    expect(sessionMatch, "bootstrap must expose both session identities").not.toBeNull();
    expect(sessionMatch![1]).toBe(sessionMatch![2]);
    expect(result.initialCommand).toContain("claude '--session-id'");
    expect(result.initialCommand).toContain("'I'\\''m working in SharkBay Task Protocol mode");
    await expect(fs.readFile(path.join(repo, "CLAUDE.md"), "utf8")).resolves.toBe("# Project Claude Rules\n\nKeep this text.\n");
  });

  it("uses agent-specific bootstrap command arguments", async () => {
    const root = await makeTempRoot("harness-bootstrap-agent-args");
    const repo = await createRealGitRepoFixture(root);
    await installHarness(repo, harnessOptions);

    const geminiResult = await prepareAgentLaunch(repo, "gemini", "gemini");
    const geminiSessionMatch = geminiResult.initialCommand.match(/^SHARKBAY_SESSION_ID='([^']+)' gemini '--session-id' '([^']+)'/);
    expect(geminiResult.injected).toBe(true);
    expect(geminiSessionMatch, "bootstrap must expose both session identities").not.toBeNull();
    expect(geminiSessionMatch![1]).toBe(geminiSessionMatch![2]);
    expect(geminiResult.initialCommand).toContain("gemini '--session-id'");
    expect(geminiResult.initialCommand).toContain("'-i' 'I'\\''m working in SharkBay Task Protocol mode");
    const qwenResult = await prepareAgentLaunch(repo, "qwen", "qwen");
    const qwenSessionMatch = qwenResult.initialCommand.match(/^SHARKBAY_SESSION_ID='([^']+)' qwen '--session-id' '([^']+)'/);
    expect(qwenResult.injected).toBe(true);
    expect(qwenSessionMatch, "bootstrap must expose both session identities").not.toBeNull();
    expect(qwenSessionMatch![1]).toBe(qwenSessionMatch![2]);
    expect(qwenResult.initialCommand).toContain("qwen '--session-id'");
    expect(qwenResult.initialCommand).toContain("'-i' 'I'\\''m working in SharkBay Task Protocol mode");
    await expect(prepareAgentLaunch(repo, "kiro", "kiro-cli chat")).resolves.toMatchObject({
      injected: true,
      initialCommand: expect.stringContaining("kiro-cli chat 'I'\\''m working in SharkBay Task Protocol mode"),
    });
    await expect(prepareAgentLaunch(repo, "dsh-tui", "dsh-tui")).resolves.toMatchObject({
      injected: true,
      initialCommand: expect.stringContaining("dsh-tui '--' 'I'\\''m working in SharkBay Task Protocol mode"),
    });
    await expect(prepareAgentLaunch(repo, "opencode", "opencode")).resolves.toMatchObject({
      injected: true,
      initialCommand: "opencode",
    });
  });

  it("skips bootstrap injection when protocol is not installed or the agent is unsupported", async () => {
    const root = await makeTempRoot("harness-bootstrap-skip");
    const repo = await createRealGitRepoFixture(root);
    await fs.mkdir(path.join(repo, ".sharkbay"), { recursive: true });

    await expect(prepareAgentLaunch(repo, "codex", "codex")).resolves.toMatchObject({
      injected: false,
      initialCommand: "codex",
      skippedReason: "not-installed",
    });
    await installHarness(repo, harnessOptions);
    await expect(prepareAgentLaunch(repo, "unknown-agent", "unknown-agent")).resolves.toMatchObject({
      injected: false,
      initialCommand: "unknown-agent",
      skippedReason: "unsupported-agent",
    });
  });

  it("uninstalls local harness files and removes only SharkBay exclude entries", async () => {
    const root = await makeTempRoot("harness-harness-uninstall");
    const repo = await createRealGitRepoFixture(root);
    await writeText(path.join(repo, ".git", "info", "exclude"), ["node_modules/", "dist/", ""].join("\n"));

    await installHarness(repo, harnessOptions);
    const result = await uninstallHarness(repo);

    expect(result.removedPaths).toContain(".sharkbay");
    expect(result.removedPaths).not.toContain("AGENTS.md");
    expect(result.excludeRemovedLines).toEqual(["/.sharkbay/"]);
    await expect(isHarnessInstalled(repo)).resolves.toBe(false);
    await expect(fs.stat(path.join(repo, ".sharkbay")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "AGENTS.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "CLAUDE.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "GEMINI.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, "QWEN.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.stat(path.join(repo, ".kiro", "steering", "sharkbay-protocol.md")).catch(() => null)).resolves.toBeNull();
    await expect(fs.readFile(path.join(repo, ".git", "info", "exclude"), "utf8")).resolves.toBe("node_modules/\ndist/\n");
  });

  it("restores preexisting local exclude content exactly", async () => {
    const root = await makeTempRoot("harness-harness-uninstall-exclude-restore");
    const repo = await createRealGitRepoFixture(root);
    const originalExclude = ["node_modules/", "/.sharkbay/", "# user note", ""].join("\n");
    await writeText(path.join(repo, ".git", "info", "exclude"), originalExclude);

    await installHarness(repo, harnessOptions);
    await uninstallHarness(repo);

    await expect(fs.readFile(path.join(repo, ".git", "info", "exclude"), "utf8")).resolves.toBe(originalExclude);
  });

  it("preserves user exclude edits made after install while removing SharkBay's line", async () => {
    const root = await makeTempRoot("harness-harness-uninstall-exclude-edits");
    const repo = await createRealGitRepoFixture(root);
    await writeText(path.join(repo, ".git", "info", "exclude"), "node_modules/\n");

    await installHarness(repo, harnessOptions);
    await writeText(path.join(repo, ".git", "info", "exclude"), "node_modules/\n/.sharkbay/\n/AGENTS.md\n");
    const result = await uninstallHarness(repo);

    expect(result.excludeRemovedLines).toEqual(["/.sharkbay/"]);
    await expect(fs.readFile(path.join(repo, ".git", "info", "exclude"), "utf8")).resolves.toBe("node_modules/\n/AGENTS.md\n");
  });

  it("cleans local exclude content without touching unrelated lines", () => {
    const cleaned = cleanLocalExcludeContent(["# local", "/.sharkbay/", "/AGENTS.md", "/CLAUDE.md", "/GEMINI.md", "/QWEN.md", "/.kiro/steering/sharkbay-protocol.md", ".env", ""].join("\n"));

    expect(cleaned.removedLines).toEqual(["/.sharkbay/"]);
    expect(cleaned.content).toBe("# local\n/AGENTS.md\n/CLAUDE.md\n/GEMINI.md\n/QWEN.md\n/.kiro/steering/sharkbay-protocol.md\n.env\n");
  });

});

async function createRealGitRepoFixture(root: string, name = "FixtureApp"): Promise<string> {
  const repo = path.join(root, name);
  await fs.mkdir(repo, { recursive: true });
  await writeJson(path.join(repo, "package.json"), { name: name.toLowerCase(), version: "1.0.0" });
  await execFileAsync("git", ["init"], { cwd: repo });
  return repo;
}
