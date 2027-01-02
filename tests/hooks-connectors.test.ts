import { spawn } from "node:child_process";
import { once } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ClaudeConnector, CodexConnector, QwenConnector, sessionHookArguments } from "../src/main/hooks/connectors/claude-family.js";
import { AgentHookStateManager } from "../src/main/hooks/state-manager.js";

import { GeminiConnector } from "../src/main/hooks/connectors/gemini.js";
import { KiroConnector } from "../src/main/hooks/connectors/kiro.js";
import { CursorConnector } from "../src/main/hooks/connectors/cursor.js";
import { HookBridge } from "../src/main/hooks/bridge.js";
import { OpenCodeConnector } from "../src/main/hooks/connectors/opencode.js";

describe("hook connectors", () => {
  it("honors explicitly supplied session configuration and keeps terminal status reports out of automatic setup", () => {
    const hookCli = "/tmp/SharkBay profile/bin/sharkbay-hook";
    expect(sessionHookArguments("claude", hookCli, "claude --settings=./local.json")).toEqual([]);
    expect(sessionHookArguments("codex", hookCli, "codex -c 'hooks.Stop=[]'")).toEqual([]);
    expect(sessionHookArguments("dsh-tui", hookCli, "dsh-tui")).toEqual([]);
    const [flag, payload] = sessionHookArguments("claude", hookCli, "claude --resume fixture");
    expect(flag).toBe("--settings");
    expect(JSON.parse(payload!).hooks.SessionStart).toEqual([
      { hooks: [{ type: "command", command: "'/tmp/SharkBay profile/bin/sharkbay-hook' --source claude" }] },
    ]);
  });

  it("forwards automatically registered hooks only for the managed Agent launch", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sb-"));
    const appDataPath = path.join(root, "app");
    const bridge = new HookBridge({ socketDir: root });
    try {
      await bridge.start(appDataPath);
      const events: unknown[] = [];
      bridge.on("event", event => events.push(event));
      async function send(agent: string) {
        const helper = spawn(process.execPath, [path.join(appDataPath, "bin", "sharkbay-hook"), "--source", "kiro", "--managed-launch"], {
          env: {
            ...process.env, SHARKBAY_DISABLED_STATUS_HOOK_AGENT: "", SHARKBAY_MANAGED_STATUS_HOOK_AGENT: agent,
            SHARKBAY_TERMINAL_SESSION_ID: "terminal", SHARKBAY_AGENT_LAUNCH_TOKEN: "terminal",
          },
        });
        helper.stdin.end('{"event":"SessionStart"}');
        await once(helper, "close");
      }
      await send("");
      await send("opencode");
      expect(events).toEqual([]);
      const expected = once(bridge, "event");
      await send("kiro");
      const [event] = await expected;
      expect(event).toMatchObject({ source: "kiro", terminalSessionId: "terminal", launchToken: "terminal" });
    } finally {
      await bridge.stop();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("uninstalls every Claude managed event while preserving user hooks and detects extra-event remnants", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharkbay-claude-roundtrip-"));
    const configPath = path.join(root, "settings.json");
    const connector = new ClaudeConnector({ configPath });
    const user = { hooks: [{ type: "command", command: "user-hook" }] };
    const extras = ["StopFailure", "PostToolUseFailure", "SubagentStart", "SubagentStop", "Elicitation", "ElicitationResult"];
    try {
      await fs.writeFile(configPath, JSON.stringify({ hooks: { StopFailure: [user] }, theme: "dark" }));
      await connector.install("/tmp/current/sharkbay-hook");
      const installed = JSON.parse(await fs.readFile(configPath, "utf8"));
      for (const name of extras) expect(installed.hooks[name].some((item: any) => item._managedBy === "sharkbay-managed")).toBe(true);
      const residual = Object.fromEntries(extras.map(name => [name, installed.hooks[name]]));
      await fs.writeFile(configPath, JSON.stringify({ hooks: residual, theme: "dark" }));
      expect(await connector.status()).toBe("installed");
      expect(await connector.status("/tmp/other/sharkbay-hook")).toBe("outdated");
      await connector.uninstall();
      expect(JSON.parse(await fs.readFile(configPath, "utf8"))).toEqual({ hooks: { StopFailure: [user] }, theme: "dark" });
      expect(await connector.status()).toBe("not_installed");
      await connector.install("/tmp/current/sharkbay-hook"); await connector.uninstall();
      expect(JSON.parse(await fs.readFile(configPath, "utf8"))).toEqual({ hooks: { StopFailure: [user] }, theme: "dark" });
    } finally { await fs.rm(root, { recursive: true, force: true }); }
  });
  it.each([ClaudeConnector, CodexConnector, QwenConnector, GeminiConnector, KiroConnector, CursorConnector, OpenCodeConnector])("detects hooks targeting an older runtime (%s)", async (Connector) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharkbay-hook-migration-"));
    const connector = new Connector();
    Object.assign(connector, {
      configPath: path.join(root, connector.id === "codex" ? "config.toml" : "settings.json"),
      configDir: root, agentsDir: root,
      pluginDir: path.join(root, "plugins", "sharkbay"),
      pluginEntry: path.join(root, "plugins", "sharkbay", "index.js"),
    });
    const current = path.join(root, "current profile", "bin", "sharkbay-hook");
    try {
      await connector.install(path.join(root, "old", "bin", "sharkbay-hook"));
      expect(await connector.status()).toBe("installed");
      expect(await connector.status(current)).toBe("outdated");
      await connector.install(current);
      expect(await connector.status(current)).toBe("installed");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("installs Codex hooks using Codex inline TOML matcher groups", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharkbay-codex-hooks-"));
    const configPath = path.join(root, "config.toml");
    const hookPath = path.join(root, "Application Support", "SharkBay", "bin", "sharkbay-hook");
    const connector = new CodexConnector();
    (connector as unknown as { configPath: string }).configPath = configPath;

    try {
      await fs.writeFile(
        configPath,
        [
          'model = "gpt-5.5"',
          "",
          "# --- sharkbay-managed-hooks-start ---",
          "[hooks.user_prompt_submit]",
          'command = "\'/old/sharkbay-hook\' --source codex"',
          "# --- sharkbay-managed-hooks-end ---",
          "",
        ].join("\n"),
        "utf8",
      );

      await connector.install(hookPath);

      const config = await fs.readFile(configPath, "utf8");
      expect(config).toContain('model = "gpt-5.5"');
      expect(config).not.toContain("[hooks.user_prompt_submit]");
      expect(config).not.toContain("/old/sharkbay-hook");
      expect(config).toContain("[[hooks.UserPromptSubmit]]");
      expect(config).toContain("[[hooks.UserPromptSubmit.hooks]]");
      expect(config).toContain("[[hooks.PreToolUse]]");
      expect(config).toContain('matcher = "*"');
      expect(config).toContain("[[hooks.PermissionRequest.hooks]]");
      expect(config).toContain("timeout = 86400");
      expect(config).toContain("[[hooks.Interrupt.hooks]]");
      expect(config).toContain('type = "command"');
      expect(config).toContain(`command = "'${hookPath}' --source codex"`);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("normalizes Codex Interrupt as the end of the active turn", () => {
    const payload = {
      hook_event_name: "Interrupt",
      session_id: "codex-session",
      turn_id: "interrupted-turn",
      cwd: "/tmp/sharkbay-project",
      permission_mode: "default",
    };

    expect(new CodexConnector().normalize(payload)).toMatchObject({
      agent: "codex",
      sessionId: "codex-session",
      event: "turn_end",
      cwd: payload.cwd,
    });
    expect(new ClaudeConnector().normalize(payload)).toBeNull();
  });

  it("stops a working Codex session when its turn is interrupted", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharkbay-codex-status-"));
    const manager = new AgentHookStateManager();
    const states: string[] = [];
    manager.registerConnector(new CodexConnector());
    manager.on("stateChange", (event) => states.push(event.state));
    const payload = { cwd: root, session_id: "codex-session", turn_id: "interrupted-turn" };

    try {
      manager.handleMessage({ source: "codex", payload: { ...payload, hook_event_name: "UserPromptSubmit" } });
      manager.handleMessage({ source: "codex", payload: { ...payload, hook_event_name: "Interrupt" } });

      expect(states).toEqual(["working", "interrupted"]);
      expect(manager.getStatus(root, payload.session_id)?.state).toBe("interrupted");
    } finally {
      manager.dispose();
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
