import type { ToolProfile } from "../../shared/types.js";
import type { InstallRecipe } from "../../shared/types.js";
import type { MachineProbeContext } from "../../core/execution-provider.js";
import type { BundledPlugin, MachineDetector } from "../plugin-host.js";

export const AGENT_PLUGIN_ID = "xyz.sharkbay.agents";

export function agentBundledPlugin(): BundledPlugin {
  return {
    manifest: {
      id: AGENT_PLUGIN_ID,
      name: "Agent CLI Detection",
      version: "1.0.0",
      publisher: "SharkBay",
      engines: { sharkbay: "^0.2.0" },
      capabilities: [
        { kind: "agent:detect" },
        { kind: "profile:machine" },
        { kind: "install:software", requiresConfirmation: true },
      ],
      contributes: {
        machineDetectors: [{ id: "agents.machine", label: "Agent CLI Detector" }],
        installers: [{ id: "agents.npm", label: "Install agents via npm" }],
      },
    },
    register(api) {
      api.registerMachineDetector(createAgentMachineDetector());
      for (const recipe of createAgentInstallRecipes()) api.registerInstallRecipe(recipe);
    },
  };
}

const agentDefinitions = [
  { id: "codex", command: "codex" },
  { id: "claude", command: "claude" },
  { id: "gemini", command: "gemini" },
  { id: "kiro", command: "kiro-cli" },
  { id: "dsh-tui", command: "dsh-tui" },
  { id: "qwen", command: "qwen" },
  { id: "opencode", command: "opencode" },
  { id: "cursor", command: "cursor-agent" },
];

export async function detectAgentTools(
  ctx: MachineProbeContext,
  options: { includeVersions?: boolean } = {},
): Promise<ToolProfile[]> {
  const includeVersions = options.includeVersions ?? true;
  return Promise.all(agentDefinitions.map(async (agent): Promise<ToolProfile> => {
    let command = agent.command;
    let executablePath = await ctx.which(command);
    if (!executablePath && agent.id === "dsh-tui") {
      executablePath = await ctx.which("dst");
      if (executablePath) command = "dst";
    }
    const version = includeVersions && executablePath ? await readVersion(ctx, executablePath) : null;
    return {
      id: agent.id,
      command,
      available: Boolean(executablePath),
      path: executablePath,
      version,
      sourcePluginId: AGENT_PLUGIN_ID,
    };
  }));
}

export function createAgentMachineDetector(): MachineDetector {
  return {
    id: "agents.machine",
    pluginId: AGENT_PLUGIN_ID,
    label: "Agent CLI Detector",
    runOn: ["standard", "deep"],
    async run(ctx) {
      const agents = await detectAgentTools(ctx);
      return { agents };
    },
  };
}

export function createAgentInstallRecipes(): InstallRecipe[] {
  return [
    npmGlobalRecipe("codex", "Install Codex CLI with npm", "npm install -g @openai/codex"),
    npmGlobalRecipe("claude", "Install Claude Code with npm", "npm install -g @anthropic-ai/claude-code"),
    npmGlobalRecipe("gemini", "Install Gemini CLI with npm", "npm install -g @google/gemini-cli"),
    {
      id: "kiro.official.script",
      toolId: "kiro",
      label: "Install Kiro CLI with official script",
      targetKinds: ["local"],
      platforms: ["darwin", "linux"],
      preconditions: [{ tool: "curl", available: true }],
      steps: [{
        kind: "command",
        command: "curl -fsSL https://cli.kiro.dev/install | bash",
        description: "Install Kiro CLI with official script",
      }],
      verification: { command: "kiro-cli", args: ["--version"] },
    },
    npmGlobalRecipe("dsh-tui", "Install dsh-TUI with npm", "npm install -g @deepseek-ai/dsh @deepseek-harness-tui/dsh-tui"),
    npmGlobalRecipe("qwen", "Install Qwen Code with npm", "npm install -g @qwen-code/qwen-code"),
    npmGlobalRecipe("opencode", "Install OpenCode with npm", "npm install -g opencode-ai"),
    {
      id: "cursor.official.script",
      toolId: "cursor",
      label: "Install Cursor CLI with official script",
      targetKinds: ["local"],
      platforms: ["darwin", "linux"],
      preconditions: [{ tool: "curl", available: true }],
      steps: [{
        kind: "command",
        command: "curl -fsSL https://cursor.com/install | bash",
        description: "Install Cursor CLI with official script",
      }],
      verification: { command: "cursor-agent", args: ["--version"] },
    },
  ];
}

async function readVersion(ctx: Parameters<MachineDetector["run"]>[0], executablePath: string): Promise<string | null> {
  const result = await ctx.run(`${shellQuote(executablePath)} --version 2>/dev/null || true`, { timeoutMs: 3000 }).catch(() => null);
  const firstLine = result?.stdout.trim().split(/\r?\n/u)[0]?.trim();
  return firstLine || null;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function npmGlobalRecipe(toolId: string, label: string, command: string): InstallRecipe {
  return {
    id: `${toolId}.npm.global`,
    toolId,
    label,
    targetKinds: ["local"],
    platforms: ["darwin", "linux", "unknown"],
    preconditions: [{ tool: "npm", available: true }],
    steps: [{ kind: "command", command, description: label }],
    verification: { command: toolId, args: ["--version"] },
  };
}
